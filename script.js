// script.js - atualizado: nova coluna maxScore, avaliação com nota/feedback/elogo,
// movimento para histórico do aluno ao aprovar/avaliar.

// --- CONFIG ---
const BACKEND_URL = ""; // coloque a URL do backend se quiser integrar (deixe vazio para usar apenas LocalStorage)
const BACKEND_TASKS_PATH = "/api/tarefas";

let viewMode = "current"; // "current" | "history"
let modalMode = "create"; // "create" | "edit"

// ----- Helpers de login -----
function init() {
  const user = requireLogin();
  window.currentUser = user;
  document.getElementById("userName").textContent = user.name;
  document.getElementById("userRoleBadge").textContent = user.role;
  document.getElementById("userRoleBadge").className = "role-badge " + user.role;

  // botão nova tarefa apenas para professor
  if (user.role === "professor") {
    document.getElementById("btnNewTask").style.display = "inline-block";
  }

  loadState();
  renderAll();
}

// ----- Estado salvo em localStorage (fallback) -----
function loadState() {
  const raw = localStorage.getItem("eduquestState");
  if (raw) {
    const parsed = JSON.parse(raw);
    window.tasks = parsed.tasks || [];
    window.students = parsed.students || {};
  } else {
    window.tasks = [];
    window.students = {};
    const known = [
      { email: "aluno@eduquest.com", name: "Gabriel" }
    ];
    known.forEach(k => {
      if (!window.students[k.email]) {
        window.students[k.email] = { name: k.name, xp: 0, approvedCount: 0, history: [] };
      } else {
        window.students[k.email].history = window.students[k.email].history || [];
      }
    });
    saveState();
  }

  // ensure every student has history array
  Object.keys(window.students || {}).forEach(email => {
    window.students[email].history = window.students[email].history || [];
  });
}

function saveState() {
  localStorage.setItem("eduquestState", JSON.stringify({ tasks: window.tasks, students: window.students }));
}

// ----- Modal control (create / edit) -----
function openTaskModal(mode, id) {
  modalMode = mode || "create";
  clearModalForm();
  document.getElementById("taskModal").classList.remove("hidden");
  document.getElementById("taskModal").setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");

  const title = modalMode === "create" ? "Nova Tarefa" : "Editar Tarefa";
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalSaveBtn").textContent = modalMode === "create" ? "Adicionar tarefa" : "Salvar alterações";

  if (modalMode === "edit" && id) {
    const t = window.tasks.find(x => x.id === id);
    if (!t) return alert("Tarefa não encontrada.");
    document.getElementById("modalTaskId").value = t.id;
    document.getElementById("modalTaskTitle").value = t.title || "";
    document.getElementById("modalTaskDesc").value = t.desc || "";
    document.getElementById("modalTaskDue").value = t.due || "";
    document.getElementById("modalTaskXP").value = t.xp || 0;
    document.getElementById("modalTaskMaxScore").value = t.maxScore || "";
  }
}

function closeTaskModal() {
  document.getElementById("taskModal").classList.add("hidden");
  document.getElementById("taskModal").setAttribute("aria-hidden", "true");
  document.body.classList.remove("modal-open");
  clearModalForm();
}

function clearModalForm() {
  document.getElementById("modalTaskId").value = "";
  document.getElementById("modalTaskTitle").value = "";
  document.getElementById("modalTaskDesc").value = "";
  document.getElementById("modalTaskDue").value = "";
  document.getElementById("modalTaskAnexo").value = "";
  document.getElementById("modalTaskXP").value = "";
  document.getElementById("modalTaskMaxScore").value = "";
}

// ----- Salvar a partir do modal (criar ou editar) -----
async function saveTaskFromModal() {
  if (currentUser.role !== "professor") return alert("Somente professores podem criar/editar tarefas.");
  const id = document.getElementById("modalTaskId").value;
  const title = document.getElementById("modalTaskTitle").value.trim();
  const desc = document.getElementById("modalTaskDesc").value.trim();
  const due = document.getElementById("modalTaskDue").value;
  const xp = parseInt(document.getElementById("modalTaskXP").value) || 0;
  const maxScoreRaw = document.getElementById("modalTaskMaxScore").value;
  const maxScore = maxScoreRaw === "" ? null : (Number.isFinite(Number(maxScoreRaw)) ? Number(maxScoreRaw) : null);
  const fileInput = document.getElementById("modalTaskAnexo");

  if (!title || !due) return alert("Título e data de entrega são obrigatórios.");

  if (modalMode === "create") {
    // create new
    const newTask = {
      id: Date.now().toString(),
      title, desc, due, createdAt: new Date().toISOString(),
      xp: xp,
      maxScore: maxScore,
      anexoName: null,
      anexoData: null,
      submissions: [],
      deleted: false
    };

    if (fileInput && fileInput.files && fileInput.files.length > 0) {
      const file = fileInput.files[0];
      newTask.anexoName = file.name;

      if (BACKEND_URL) {
        try {
          const form = new FormData();
          form.append("title", title);
          form.append("desc", desc);
          form.append("due", due);
          form.append("xp", xp);
          form.append("maxScore", maxScore);
          form.append("file", file);
          const res = await fetch(BACKEND_URL + BACKEND_TASKS_PATH, {
            method: "POST",
            body: form
          });
          if (res.ok) {
            const data = await res.json().catch(()=>null);
            if (data && data.id) newTask.id = data.id.toString();
            if (data && data.anexoUrl) newTask.anexoUrl = data.anexoUrl;
          } else {
            console.warn("Erro ao enviar para backend:", res.status);
          }
        } catch (err) {
          console.error("Erro ao enviar para backend:", err);
        }
      } else {
        // base64 fallback
        const reader = new FileReader();
        await new Promise((resolve) => {
          reader.onload = function(e) {
            newTask.anexoData = e.target.result;
            resolve();
          };
          reader.readAsDataURL(file);
        });
      }
    } else {
      if (BACKEND_URL) {
        try {
          const payload = { title, desc, due, xp, maxScore };
          const res = await fetch(BACKEND_URL + BACKEND_TASKS_PATH, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });
          if (res.ok) {
            const data = await res.json().catch(()=>null);
            if (data && data.id) newTask.id = data.id.toString();
          }
        } catch (err) {
          console.error("Erro ao enviar para backend:", err);
        }
      }
    }

    window.tasks.unshift(newTask);
    saveState();
    clearModalForm();
    closeTaskModal();
    renderAll();
    alert("Tarefa adicionada.");
  } else {
    // edit existing
    const t = window.tasks.find(x => x.id === id);
    if (!t) return alert("Tarefa não encontrada.");

    t.title = title;
    t.desc = desc;
    t.due = due;
    t.xp = xp;
    t.maxScore = maxScore;

    if (fileInput && fileInput.files && fileInput.files.length > 0) {
      const file = fileInput.files[0];
      t.anexoName = file.name;

      if (BACKEND_URL) {
        try {
          const form = new FormData();
          form.append("title", t.title);
          form.append("desc", t.desc);
          form.append("due", t.due);
          form.append("xp", t.xp);
          form.append("maxScore", t.maxScore);
          form.append("file", file);
          const res = await fetch(BACKEND_URL + BACKEND_TASKS_PATH + "/" + t.id, {
            method: "PUT",
            body: form
          });
          if (res.ok) {
            const data = await res.json().catch(()=>null);
            if (data && data.anexoUrl) t.anexoUrl = data.anexoUrl;
          }
        } catch (err) {
          console.error("Erro ao enviar anexo ao backend:", err);
        }
      } else {
        const reader = new FileReader();
        await new Promise((resolve) => {
          reader.onload = function(e) {
            t.anexoData = e.target.result;
            resolve();
          };
          reader.readAsDataURL(file);
        });
      }
    }

    saveState();
    closeTaskModal();
    renderAll();
    alert("Tarefa atualizada.");
  }
}

// ----- Tabs -----
function setViewMode(mode) {
  viewMode = mode;
  document.getElementById("tabCurrent").classList.toggle("active", mode === "current");
  document.getElementById("tabHistory").classList.toggle("active", mode === "history");
  renderAll();
}

// ----- Submissões / Aprovação / Rejeição / Avaliação / Delete -----
function submitTask(id) {
  if (currentUser.role !== "aluno") return;
  const t = window.tasks.find(x => x.id === id);
  if (!t) return;
  const existing = t.submissions.find(s => s.studentEmail === currentUser.email);
  if (existing) return alert("Você já marcou essa tarefa para revisão.");
  const submission = {
    studentEmail: currentUser.email,
    studentName: currentUser.name,
    at: new Date().toISOString(),
    approved: false,
    approvedAt: null,
    xpAwarded: 0,
    score: null,
    feedbackText: null,
    praiseLevel: 0
  };
  t.submissions.push(submission);
  if (!window.students[currentUser.email]) {
    window.students[currentUser.email] = { name: currentUser.name, xp: 0, approvedCount: 0, history: [] };
  }
  saveState();
  renderAll();
  alert("Solicitação enviada ao professor.");
}

function approveSubmission(taskId, studentEmail) {
  if (currentUser.role !== "professor") return;
  const t = window.tasks.find(x => x.id === taskId);
  if (!t) return;
  const sIndex = t.submissions.findIndex(sub => sub.studentEmail === studentEmail);
  if (sIndex < 0) return;
  const s = t.submissions[sIndex];
  if (s.approved) return alert("Já aprovado.");

  // base XP: usar xp definido na tarefa (se existir) senão usar 10
  let xp = (t.xp && Number.isInteger(t.xp) && t.xp > 0) ? t.xp : 10;

  // bônus por prazo
  const dueDate = new Date(t.due + "T23:59:59");
  const submittedAt = new Date(s.at);
  if (submittedAt <= dueDate) xp += 5;

  // bônus por ordem (top3)
  const ordered = t.submissions.slice().sort((a,b) => new Date(a.at) - new Date(b.at));
  const pos = ordered.findIndex(x => x.studentEmail === studentEmail);
  if (pos === 0) xp += 5;
  else if (pos === 1) xp += 3;
  else if (pos === 2) xp += 1;

  s.approved = true;
  s.approvedAt = new Date().toISOString();
  s.xpAwarded = xp;
  // score/feedback/praise may remain null if not evaluated

  // apply xp to student
  if (!window.students[studentEmail]) {
    window.students[studentEmail] = { name: s.studentName, xp: 0, approvedCount: 0, history: [] };
  }
  window.students[studentEmail].xp += xp;
  window.students[studentEmail].approvedCount += 1;

  // move to student's history (compact info)
  const histItem = {
    taskId: t.id,
    title: t.title,
    due: t.due,
    approvedAt: s.approvedAt,
    xpAwarded: s.xpAwarded,
    score: s.score,
    feedbackText: s.feedbackText,
    praiseLevel: s.praiseLevel
  };
  window.students[studentEmail].history = window.students[studentEmail].history || [];
  window.students[studentEmail].history.unshift(histItem);

  // remove submission from task (moves to history)
  t.submissions.splice(sIndex, 1);

  saveState();
  renderAll();
  alert(`Aprovado! ${s.studentName} recebeu ${xp} XP.`);
}

function rejectSubmission(taskId, studentEmail) {
  if (currentUser.role !== "professor") return;
  const t = window.tasks.find(x => x.id === taskId);
  if (!t) return;
  const idx = t.submissions.findIndex(s => s.studentEmail === studentEmail);
  if (idx < 0) return;
  if (!confirm("Devolver/rejeitar essa submissão (irá remover a solicitação)?")) return;
  t.submissions.splice(idx,1);
  saveState();
  renderAll();
}

function deleteTask(id) {
  if (currentUser.role !== "professor") return;
  if (!confirm("Excluir essa tarefa?")) return;
  const idx = window.tasks.findIndex(x => x.id === id);
  if (idx >= 0) window.tasks.splice(idx, 1);
  saveState();
  renderAll();
}

// ----- Avaliação (mini modal) -----
function openEvalModal(taskId, studentEmail) {
  if (currentUser.role !== "professor") return;
  const t = window.tasks.find(x => x.id === taskId);
  if (!t) return alert("Tarefa não encontrada.");
  const s = t.submissions.find(x => x.studentEmail === studentEmail);
  if (!s) return alert("Submissão não encontrada.");

  // populate eval modal fields
  document.getElementById("evalTaskId").value = taskId;
  document.getElementById("evalStudentEmail").value = studentEmail;
  document.getElementById("evalScore").value = (s.score !== null && s.score !== undefined) ? s.score : (t.maxScore || 0);
  document.getElementById("evalFeedback").value = s.feedbackText || "";
  document.getElementById("evalPraiseLevel").value = s.praiseLevel || 0;
  // set praise UI
  document.querySelectorAll('.praise-btn').forEach(b => b.classList.remove('active'));
  if (s.praiseLevel) {
    const btn = document.querySelector(`.praise-btn[data-praise="${s.praiseLevel}"]`);
    if (btn) btn.classList.add('active');
  }

  document.getElementById("evalMaxSpan").textContent = t.maxScore || 10;

  document.getElementById("evalModal").classList.remove("hidden");
  document.getElementById("evalModal").setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");
}

function closeEvalModal() {
  document.getElementById("evalModal").classList.add("hidden");
  document.getElementById("evalModal").setAttribute("aria-hidden", "true");
  document.body.classList.remove("modal-open");
}

function setPraise(btn) {
  const lvl = Number(btn.getAttribute('data-praise') || 0);
  document.getElementById("evalPraiseLevel").value = lvl;
  document.querySelectorAll('.praise-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

function saveEvaluationFromModal() {
  const taskId = document.getElementById("evalTaskId").value;
  const studentEmail = document.getElementById("evalStudentEmail").value;
  const scoreRaw = document.getElementById("evalScore").value;
  const feedbackText = document.getElementById("evalFeedback").value.trim();
  const praiseLevel = parseInt(document.getElementById("evalPraiseLevel").value || "0", 10);

  const t = window.tasks.find(x => x.id === taskId);
  if (!t) return alert("Tarefa não encontrada.");
  const sIndex = t.submissions.findIndex(x => x.studentEmail === studentEmail);
  if (sIndex < 0) return alert("Submissão não encontrada.");

  let score = scoreRaw === "" ? null : Number(scoreRaw);
  if (score !== null && t.maxScore !== null && t.maxScore !== undefined) {
    if (score > t.maxScore) score = t.maxScore;
    if (score < 0) score = 0;
  }

  // compute xp as before (use t.xp) but teacher can evaluate and still award xp
  let xp = (t.xp && Number.isInteger(t.xp) && t.xp > 0) ? t.xp : 10;
  const dueDate = new Date(t.due + "T23:59:59");
  const submittedAt = new Date(t.submissions[sIndex].at);
  if (submittedAt <= dueDate) xp += 5;
  const ordered = t.submissions.slice().sort((a,b) => new Date(a.at) - new Date(b.at));
  const pos = ordered.findIndex(x => x.studentEmail === studentEmail);
  if (pos === 0) xp += 5;
  else if (pos === 1) xp += 3;
  else if (pos === 2) xp += 1;

  // set fields on submission (we will move to history)
  const s = t.submissions[sIndex];
  s.approved = true;
  s.approvedAt = new Date().toISOString();
  s.xpAwarded = xp;
  s.score = score;
  s.feedbackText = feedbackText;
  s.praiseLevel = praiseLevel;

  if (!window.students[studentEmail]) {
    window.students[studentEmail] = { name: s.studentName, xp: 0, approvedCount: 0, history: [] };
  }
  window.students[studentEmail].xp += xp;
  window.students[studentEmail].approvedCount += 1;

  // push to student's history
  const histItem = {
    taskId: t.id,
    title: t.title,
    due: t.due,
    approvedAt: s.approvedAt,
    xpAwarded: s.xpAwarded,
    score: s.score,
    feedbackText: s.feedbackText,
    praiseLevel: s.praiseLevel
  };
  window.students[studentEmail].history = window.students[studentEmail].history || [];
  window.students[studentEmail].history.unshift(histItem);

  // remove submission from task
  t.submissions.splice(sIndex, 1);

  saveState();
  closeEvalModal();
  renderAll();
  alert("Avaliação salva e submissão movida para o histórico do aluno.");
}

// ----- Renderização adaptada (com histórico e avaliação) -----
function renderAll() {
  renderTasks();
  renderSidebar();
  renderRanking();
  updateUserCounters();
}

function renderTasks() {
  const cont = document.getElementById("tasksList");
  cont.innerHTML = "";
  if (!window.tasks.length) {
    cont.innerHTML = "<p>Nenhuma tarefa criada ainda.</p>";
    return;
  }

  const now = new Date();
  const currentTasks = window.tasks.filter(t => !t.deleted && new Date(t.due + "T23:59:59") >= now);
  const pastTasks = window.tasks.filter(t => !t.deleted && new Date(t.due + "T23:59:59") < now);

  let toShow = [];
  document.getElementById("tasksTitle").textContent = (viewMode === "current") ? "Tarefas Atuais" : "Histórico de Tarefas";

  if (viewMode === "current") {
    toShow = currentTasks;
  } else {
    // if user is student, show THEIR history (items moved to students[email].history)
    if (currentUser.role === "aluno") {
      // render student's approval history (not tasks themselves)
      const hist = (window.students[currentUser.email] && window.students[currentUser.email].history) || [];
      if (!hist.length) {
        cont.innerHTML = "<p>Você ainda não tem itens no histórico.</p>";
        return;
      }
      hist.forEach(h => {
        const card = document.createElement("div");
        card.className = "task-card";
        const header = document.createElement("div");
        header.className = "task-header";
        header.innerHTML = `<strong>${escapeHtml(h.title)}</strong> <span class="due">Aprovado: ${new Date(h.approvedAt).toLocaleDateString()}</span>`;
        card.appendChild(header);

        const xpInfo = document.createElement("div");
        xpInfo.innerHTML = `<small class="muted">XP recebido: ${h.xpAwarded || 0}</small>`;
        card.appendChild(xpInfo);

        if (h.score !== null && h.score !== undefined) {
          const scoreLine = document.createElement("p");
          scoreLine.innerHTML = `<strong>Nota: </strong> ${h.score}`;
          card.appendChild(scoreLine);
        }

        if (h.feedbackText) {
          const fb = document.createElement("p");
          fb.textContent = `Feedback: ${h.feedbackText}`;
          card.appendChild(fb);
        }

        if (h.praiseLevel) {
          const p = document.createElement("p");
          p.innerHTML = `<strong>Elogio:</strong> ${praiseLabel(h.praiseLevel)}`;
          card.appendChild(p);
        }

        cont.appendChild(card);
      });
      return;
    } else {
      // professor: show past tasks (as before)
      toShow = pastTasks;
    }
  }

  if (!toShow.length) {
    cont.innerHTML = `<p>Sem tarefas para esta aba.</p>`;
    return;
  }

  toShow.forEach(task => {
    const card = document.createElement("div");
    card.className = "task-card";

    const header = document.createElement("div");
    header.className = "task-header";
    let scoreInfo = "";
    if (task.maxScore !== null && task.maxScore !== undefined) {
      scoreInfo = ` • Nota total: ${task.maxScore}`;
    }
    header.innerHTML = `<strong>${escapeHtml(task.title)}</strong> <span class="due">Entrega: ${task.due}${scoreInfo}</span>`;
    card.appendChild(header);

    const xpInfo = document.createElement("div");
    xpInfo.innerHTML = `<small class="muted">Vale: ${task.xp || 0} XP${task.maxScore ? ' • Máx nota: ' + task.maxScore : ''}</small>`;
    card.appendChild(xpInfo);

    if (task.desc) {
      const p = document.createElement("p");
      p.textContent = task.desc;
      card.appendChild(p);
    }

    if (task.anexoName) {
      const aWrap = document.createElement("div");
      aWrap.className = "task-anexo";
      if (task.anexoUrl) {
        aWrap.innerHTML = `Anexo: <a href="${task.anexoUrl}" target="_blank">${escapeHtml(task.anexoName)}</a>`;
      } else if (task.anexoData) {
        const link = document.createElement("a");
        link.href = task.anexoData;
        link.target = "_blank";
        link.textContent = task.anexoName;
        aWrap.innerHTML = "Anexo: ";
        aWrap.appendChild(link);
      } else {
        aWrap.textContent = `Anexo: ${task.anexoName}`;
      }
      card.appendChild(aWrap);
    }

    const statusWrap = document.createElement("div");
    statusWrap.className = "task-submissions";

    if (task.submissions.length === 0) {
      const p = document.createElement("p");
      p.textContent = "Nenhuma solicitação de conclusão ainda.";
      statusWrap.appendChild(p);
    } else {
      // list submissions oldest -> newest
      task.submissions.slice().sort((a,b) => new Date(a.at) - new Date(b.at)).forEach(s => {
        const sub = document.createElement("div");
        sub.className = "submission-line";
        const when = new Date(s.at).toLocaleString();
        const approvedBadge = s.approved ? `<span class="badge approved">Aprovado +${s.xpAwarded || 0}XP</span>` :
                              `<span class="badge pending">Aguardando</span>`;
        sub.innerHTML = `<span class="sub-name">${escapeHtml(s.studentName)}</span> <small>${when}</small> ${approvedBadge}`;

        if (currentUser.role === "professor") {
          const btnEval = document.createElement("button");
          btnEval.className = "btn tiny";
          btnEval.textContent = "Avaliar";
          btnEval.onclick = () => openEvalModal(task.id, s.studentEmail);
          sub.appendChild(btnEval);

          const btnApprove = document.createElement("button");
          btnApprove.className = "btn tiny";
          btnApprove.textContent = "Aprovar";
          btnApprove.onclick = () => approveSubmission(task.id, s.studentEmail);
          sub.appendChild(btnApprove);

          const btnReject = document.createElement("button");
          btnReject.className = "btn tiny outline";
          btnReject.textContent = "Devolver";
          btnReject.onclick = () => rejectSubmission(task.id, s.studentEmail);
          sub.appendChild(btnReject);
        } else {
          // aluno vê se está pendente ou se já foi aprovado => but if approved we moved it to history so usually won't see approved here
          const mySub = task.submissions.find(x => x.studentEmail === currentUser.email);
          if (mySub && mySub.studentEmail === s.studentEmail) {
            // this is my submission
            if (mySub.approved) {
              sub.innerHTML += ` <span class="badge approved">Aprovado +${mySub.xpAwarded}</span>`;
            } else {
              sub.innerHTML += ` <span class="badge pending">Solicitado</span>`;
            }
          }
        }

        statusWrap.appendChild(sub);
      });
    }

    card.appendChild(statusWrap);

    const actions = document.createElement("div");
    actions.className = "task-actions";

    if (currentUser.role === "professor") {
      const btnEdit = document.createElement("button");
      btnEdit.className = "btn tiny";
      btnEdit.textContent = "Editar";
      btnEdit.onclick = () => openTaskModal('edit', task.id);
      actions.appendChild(btnEdit);

      const btnDel = document.createElement("button");
      btnDel.className = "btn tiny danger";
      btnDel.textContent = "Excluir";
      btnDel.onclick = () => deleteTask(task.id);
      actions.appendChild(btnDel);
    } else {
      const mySub = task.submissions.find(s => s.studentEmail === currentUser.email);
      if (!mySub) {
        const btnSubmit = document.createElement("button");
        btnSubmit.className = "btn";
        btnSubmit.textContent = "Concluí (solicitar aprovação)";
        btnSubmit.onclick = () => submitTask(task.id);
        actions.appendChild(btnSubmit);
      } else {
        const read = document.createElement("span");
        if (mySub.approved) {
          read.innerHTML = `<span class="badge approved">Aprovado +${mySub.xpAwarded}XP</span>`;
        } else {
          read.innerHTML = `<span class="badge pending">Solicitado</span>`;
        }
        actions.appendChild(read);
      }
    }

    card.appendChild(actions);
    cont.appendChild(card);
  });
}

function renderSidebar() {
  if (currentUser.role === "aluno") {
    const s = window.students[currentUser.email] || { xp: 0, approvedCount: 0, history: [] };
    document.getElementById("xp").textContent = s.xp;
    document.getElementById("level").textContent = computeLevel(s.xp);
    document.getElementById("approvedCount").textContent = s.approvedCount;
  } else {
    const totalApproved = Object.values(window.students).reduce((a,b)=>a+(b.approvedCount||0),0);
    document.getElementById("xp").textContent = "-";
    document.getElementById("level").textContent = "-";
    document.getElementById("approvedCount").textContent = totalApproved;
  }
}

function renderRanking() {
  const list = document.getElementById("rankingList");
  list.innerHTML = "";
  const arr = Object.entries(window.students).map(([email,data]) => ({ email, ...data }));
  arr.sort((a,b) => (b.xp||0) - (a.xp||0));
  arr.forEach(s => {
    const li = document.createElement("li");
    li.innerHTML = `${escapeHtml(s.name)} — ${s.xp || 0} XP (${s.approvedCount||0} aprov.)`;
    list.appendChild(li);
  });
}

function updateUserCounters() {
  renderSidebar();
}

function computeLevel(xp) {
  if (!xp) return 1;
  return Math.floor(xp / 50) + 1;
}

function praiseLabel(level) {
  if (!level) return "";
  if (level === 1) return "Bom";
  if (level === 2) return "Muito Bom";
  if (level === 3) return "Excelente";
  if (level === 4) return "Espetacular";
  return "";
}

function escapeHtml(str) {
  if (!str) return "";
  return str.replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}
