// auth.js - controle simples usando localStorage (apenas para protótipo/local)
const users = [
  { email: "prof@eduquest.com", password: "123456", name: "Prof. Diego Moraes", role: "professor" },
  { email: "aluno@eduquest.com", password: "123456", name: "Gabriel", role: "aluno" }
];

function login() {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value.trim();
  if (!email || !password) { alert("Preencha todos os campos!"); return; }

  const user = users.find(u => u.email === email && u.password === password);
  if (user) {
    // salva objeto do usuário no localStorage
    localStorage.setItem("loggedUser", JSON.stringify({
      email: user.email,
      name: user.name,
      role: user.role
    }));
    window.location.href = "eduquest.html";
  } else {
    alert("Email ou senha incorretos!");
  }
}

function logout() {
  localStorage.removeItem("loggedUser");
  window.location.href = "index.html";
}

function getLoggedUser() {
  const s = localStorage.getItem("loggedUser");
  return s ? JSON.parse(s) : null;
}

function requireLogin() {
  const u = getLoggedUser();
  if (!u) window.location.href = "index.html";
  return u;
}
