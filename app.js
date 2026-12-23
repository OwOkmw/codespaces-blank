const STORAGE_KEY = "dasibom-wrong-answers-v1";
let storageReadError = false;

const state = {
  questions: loadQuestions(),
  currentView: "home",
  reviewQueue: [],
  reviewIndex: 0,
  answerVisible: false,
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const today = startOfDay(new Date());

function loadQuestions() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter((item) =>
      item && typeof item.id === "string" &&
      typeof item.subject === "string" &&
      typeof item.question === "string" &&
      typeof item.answer === "string"
    ).map((item) => ({
      ...item,
      note: typeof item.note === "string" ? item.note : "",
      reviewCount: Number.isFinite(item.reviewCount) ? item.reviewCount : 0,
      correctStreak: Number.isFinite(item.correctStreak) ? item.correctStreak : 0,
      nextReview: Number.isFinite(item.nextReview) ? item.nextReview : Date.now(),
    }));
  } catch (error) {
    console.error("오답 기록을 불러오지 못했습니다.", error);
    storageReadError = true;
    return [];
  }
}

function saveQuestions() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.questions));
  } catch (error) {
    console.error("오답 기록을 저장하지 못했습니다.", error);
    showToast("저장에 실패했어요. 브라우저 저장 공간을 확인해 주세요.");
  }
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function isDue(item) {
  return item.nextReview <= today;
}

function formatDate(timestamp) {
  return new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric" }).format(new Date(timestamp));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function updateDashboard() {
  const dueItems = state.questions.filter(isDue);
  const reviewed = state.questions.reduce((sum, item) => sum + item.reviewCount, 0);
  const mastered = state.questions.filter((item) => item.correctStreak >= 3).length;
  $("#stat-total").innerHTML = `${state.questions.length}<span>개</span>`;
  $("#stat-due").innerHTML = `${dueItems.length}<span>개</span>`;
  $("#stat-reviewed").innerHTML = `${reviewed}<span>회</span>`;
  $("#stat-mastered").innerHTML = `${mastered}<span>개</span>`;
  $("#nav-due").textContent = dueItems.length;

  $("#home-review-content").innerHTML = dueItems.length
    ? `<div class="review-preview">
        <div class="review-preview-icon">↻</div>
        <div><strong>오늘 복습할 문제가 있어요</strong><p>잠깐 시간을 내어 기억을 꺼내 볼까요?</p></div>
        <span class="preview-count">${dueItems.length}<small>개</small></span>
      </div>`
    : `<div class="empty-review"><div class="empty-icon">✓</div><strong>오늘 복습할 문제를 모두 확인했어요!</strong><p>${state.questions.length ? "새로 기록하거나, 내일 다시 만나요." : "첫 오답을 기록하고 복습을 시작해 보세요."}</p></div>`;

  const recent = [...state.questions].sort((a, b) => b.createdAt - a.createdAt).slice(0, 3);
  $("#recent-list").innerHTML = recent.length
    ? `<div class="recent-list">${recent.map((item) => `
        <div class="recent-item"><span class="subject-dot"></span>
          <div><strong>${escapeHtml(item.question.replace(/\s+/g, " "))}</strong><small>${escapeHtml(item.subject)} · ${formatDate(item.createdAt)}</small></div>
        </div>`).join("")}</div>`
    : `<div class="recent-empty">아직 기록한 오답이 없어요. 첫 문제를 추가해 보세요!</div>`;
}

function updateSubjectFilter() {
  const select = $("#subject-filter");
  const selected = select.value;
  const subjects = [...new Set(state.questions.map((item) => item.subject))].sort((a, b) => a.localeCompare(b, "ko"));
  select.innerHTML = `<option value="">모든 과목</option>${subjects.map((subject) => `<option value="${escapeHtml(subject)}">${escapeHtml(subject)}</option>`).join("")}`;
  if (subjects.includes(selected)) select.value = selected;
}

function renderLibrary() {
  updateSubjectFilter();
  const query = $("#search-input").value.trim().toLocaleLowerCase();
  const subject = $("#subject-filter").value;
  const filtered = [...state.questions]
    .filter((item) => !subject || item.subject === subject)
    .filter((item) => !query || [item.subject, item.question, item.answer, item.note].some((text) => text.toLocaleLowerCase().includes(query)))
    .sort((a, b) => b.createdAt - a.createdAt);

  $("#result-count").textContent = `${filtered.length}개`;
  $("#library-list").innerHTML = filtered.length
    ? filtered.map((item) => `<article class="question-list-item">
        <div>
          <div class="question-item-meta"><span class="subject-chip">${escapeHtml(item.subject)}</span><span class="due-label ${isDue(item) ? "due-now" : ""}">${isDue(item) ? "복습할 때예요" : `${formatDate(item.nextReview)} 복습 예정`}</span></div>
          <p class="question-item-title">${escapeHtml(item.question)}</p>
          <p class="question-item-answer">정답 · ${escapeHtml(item.answer)}</p>
          ${item.note ? `<p class="question-item-answer">기억할 점 · ${escapeHtml(item.note)}</p>` : ""}
        </div>
        <div class="question-item-actions"><button class="small-action" data-review="${escapeHtml(item.id)}">복습하기</button><button class="small-action delete" data-delete="${escapeHtml(item.id)}">삭제</button></div>
      </article>`).join("")
    : `<div class="list-empty">${state.questions.length ? "검색 결과가 없어요. 다른 키워드로 찾아보세요." : "아직 기록한 오답이 없어요.<br />틀린 문제를 기록하고 복습을 시작해 보세요."}</div>`;
}

function renderReview() {
  const stage = $("#review-stage");
  if (!state.reviewQueue.length) {
    const due = state.questions.filter(isDue);
    if (due.length) {
      state.reviewQueue = due.map((item) => item.id);
      state.reviewIndex = 0;
    }
  }

  const item = state.questions.find((question) => question.id === state.reviewQueue[state.reviewIndex]);
  if (!item) {
    stage.innerHTML = `<div class="review-layout review-complete">
      <div class="complete-illustration">✓</div><h2>${state.reviewQueue.length ? "오늘 복습 끝!" : "오늘 복습할 문제가 없어요"}</h2>
      <p>${state.reviewQueue.length ? `${state.reviewQueue.length}개의 문제를 다시 살펴봤어요. 오늘도 한 걸음 나아갔네요!` : "새 오답을 기록하거나, 복습할 날이 되면 다시 만나요."}</p>
      <button class="button button-primary" data-go="home">대시보드로 돌아가기</button>
    </div>`;
    return;
  }

  const progress = Math.round((state.reviewIndex / state.reviewQueue.length) * 100);
  stage.innerHTML = `<div class="review-layout">
    <div class="review-progress"><span>오늘의 학습</span><span>${state.reviewIndex + 1} / ${state.reviewQueue.length}</span></div>
    <div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div>
    <article class="review-card">
      <div class="review-card-top"><span class="subject-chip">${escapeHtml(item.subject)}</span><span class="review-date">기록일 ${formatDate(item.createdAt)}</span></div>
      <p class="question-label">문제를 보고 정답을 떠올려 보세요</p>
      <p class="review-question">${escapeHtml(item.question)}</p>
      ${state.answerVisible
        ? `<div class="answer-box"><p class="answer-label">정답</p><p>${escapeHtml(item.answer)}</p>${item.note ? `<p class="answer-note">기억할 점 · ${escapeHtml(item.note)}</p>` : ""}</div>
          <div class="review-actions"><button class="review-again" data-result="again">아직 헷갈려요</button><button class="review-known" data-result="known">기억났어요 ✓</button></div>`
        : `<button class="reveal-button" data-action="reveal">정답 확인하기 <span>↓</span></button>`}
    </article>
  </div>`;
}

function openReview(items) {
  navigate("review", items);
}

function navigate(view, reviewItems = null) {
  state.currentView = view;
  $$(".view").forEach((section) => section.classList.toggle("active", section.id === `${view}-view`));
  $$(".nav-link").forEach((button) => button.classList.toggle("active", button.dataset.view === view));
  const labels = { home: "대시보드", review: "오늘의 복습", library: "오답 목록" };
  $("#topbar-section").textContent = labels[view];
  if (view === "home") updateDashboard();
  if (view === "review") {
    state.reviewQueue = (reviewItems || state.questions.filter(isDue)).map((item) => item.id);
    state.reviewIndex = 0;
    state.answerVisible = false;
    renderReview();
  }
  if (view === "library") renderLibrary();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

let toastTimer;
function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function openDialog() {
  $("#add-dialog").showModal();
  $("#add-form").elements.subject.focus();
}

$("#today-label").textContent = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", day: "numeric", weekday: "short" }).format(new Date());

$$(".nav-link").forEach((button) => button.addEventListener("click", () => navigate(button.dataset.view)));
$$("[data-go]").forEach((button) => button.addEventListener("click", () => navigate(button.dataset.go)));
$("#open-add").addEventListener("click", openDialog);
$("#open-add-library").addEventListener("click", openDialog);
$("#close-dialog").addEventListener("click", () => $("#add-dialog").close());
$("#cancel-dialog").addEventListener("click", () => $("#add-dialog").close());
$("#add-dialog").addEventListener("click", (event) => {
  if (event.target === $("#add-dialog")) $("#add-dialog").close();
});

$("#add-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const formData = new FormData(event.currentTarget);
  const item = {
    id: crypto.randomUUID(),
    subject: String(formData.get("subject")).trim(),
    question: String(formData.get("question")).trim(),
    answer: String(formData.get("answer")).trim(),
    note: String(formData.get("note")).trim(),
    createdAt: Date.now(),
    nextReview: today,
    reviewCount: 0,
    correctStreak: 0,
  };
  if (!item.subject || !item.question || !item.answer) return;
  state.questions.push(item);
  saveQuestions();
  event.currentTarget.reset();
  $("#add-dialog").close();
  updateDashboard();
  if (state.currentView === "library") renderLibrary();
  showToast("오답을 기록했어요. 오늘부터 복습할 수 있어요!");
});

$("#review-stage").addEventListener("click", (event) => {
  const goButton = event.target.closest("[data-go]");
  if (goButton) {
    navigate(goButton.dataset.go);
    return;
  }
  const reveal = event.target.closest("[data-action='reveal']");
  if (reveal) {
    state.answerVisible = true;
    renderReview();
    return;
  }
  const resultButton = event.target.closest("[data-result]");
  if (!resultButton) return;
  const item = state.questions.find((question) => question.id === state.reviewQueue[state.reviewIndex]);
  if (!item) return;
  item.reviewCount += 1;
  if (resultButton.dataset.result === "known") {
    item.correctStreak += 1;
    const intervals = [1, 3, 7, 14, 30];
    const days = intervals[Math.min(item.correctStreak - 1, intervals.length - 1)];
    item.nextReview = startOfDay(new Date(Date.now() + days * 24 * 60 * 60 * 1000));
    showToast(`${days}일 뒤에 다시 복습하도록 저장했어요.`);
  } else {
    item.correctStreak = 0;
    item.nextReview = startOfDay(new Date(Date.now() + 24 * 60 * 60 * 1000));
    showToast("괜찮아요! 내일 다시 복습해 봐요.");
  }
  saveQuestions();
  state.reviewIndex += 1;
  state.answerVisible = false;
  updateDashboard();
  if (storageReadError) showToast("저장된 오답을 불러오지 못했어요. 브라우저 저장 공간을 확인해 주세요.");
  renderReview();
});

$("#library-list").addEventListener("click", (event) => {
  const reviewButton = event.target.closest("[data-review]");
  if (reviewButton) {
    const item = state.questions.find((question) => question.id === reviewButton.dataset.review);
    if (item) openReview([item]);
    return;
  }
  const deleteButton = event.target.closest("[data-delete]");
  if (deleteButton) {
    const item = state.questions.find((question) => question.id === deleteButton.dataset.delete);
    if (!item || !window.confirm("이 오답 기록을 삭제할까요?")) return;
    state.questions = state.questions.filter((question) => question.id !== item.id);
    state.reviewQueue = state.reviewQueue.filter((id) => id !== item.id);
    saveQuestions();
    renderLibrary();
    updateDashboard();
    showToast("오답 기록을 삭제했어요.");
  }
});

$("#search-input").addEventListener("input", renderLibrary);
$("#subject-filter").addEventListener("change", renderLibrary);

$("#home-view").addEventListener("click", (event) => {
  if (event.target.closest("[data-go='review']")) openReview(state.questions.filter(isDue));
  if (event.target.closest("[data-go='library']")) navigate("library");
});

updateDashboard();
