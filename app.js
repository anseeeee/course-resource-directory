
// Course Resource Directory - Firebase Authentication + Cloud Firestore

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  addDoc,
  doc,
  updateDoc,
  deleteDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// ---------------------------------------------------------------------
// State
// ---------------------------------------------------------------------
let currentUser = null;
let categories = [];
let resources = [];
let unsubCategories = null;
let unsubResources = null;
let filter = { type: "all", categoryId: null }; // all | bookmarked | category
let searchTerm = "";
let editingId = null;

// ---------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------
const $ = (id) => document.getElementById(id);

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  children.flat().forEach((child) => node.append(child));
  return node;
}

let toastTimer;
function toast(message, isError = false) {
  const t = $("toast");
  t.textContent = message;
  t.className = "toast" + (isError ? " error" : "");
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3500);
}

function friendlyError(err) {
  const map = {
    "auth/invalid-credential": "Wrong email or password.",
    "auth/invalid-email": "Please enter a valid email address.",
    "auth/email-already-in-use": "This email is already registered. Try logging in.",
    "auth/weak-password": "Password must be at least 6 characters.",
    "auth/too-many-requests": "Too many attempts. Please wait a bit and try again.",
    "auth/network-request-failed": "Network error. Check your internet connection.",
    "permission-denied": "Permission denied by Firestore Security Rules.",
    "unavailable": "Firestore is unavailable. Check your connection."
  };
  const code = err && err.code ? err.code.replace("firestore/", "") : "";
  return map[code] || (err && err.message) || "Something went wrong.";
}

// Make sure the link is a valid http/https URL; add https:// if missing.
function normalizeUrl(raw) {
  let value = raw.trim();
  if (!/^https?:\/\//i.test(value)) value = "https://" + value;
  try {
    const u = new URL(value);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname.includes(".")) return null;
    return u.href;
  } catch {
    return null;
  }
}

function categoryName(id) {
  const c = categories.find((x) => x.id === id);
  return c ? c.name : "Uncategorized";
}

// ---------------------------------------------------------------------
// AUTHENTICATION
// ---------------------------------------------------------------------
$("tab-login").onclick = () => showAuthTab("login");
$("tab-register").onclick = () => showAuthTab("register");

function showAuthTab(tab) {
  const isLogin = tab === "login";
  $("login-form").hidden = !isLogin;
  $("register-form").hidden = isLogin;
  $("tab-login").classList.toggle("active", isLogin);
  $("tab-register").classList.toggle("active", !isLogin);
}

$("register-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const cred = await createUserWithEmailAndPassword(
      auth,
      $("register-email").value.trim(),
      $("register-password").value
    );
    await updateProfile(cred.user, { displayName: $("register-name").value.trim() });
    $("user-name").textContent = cred.user.displayName || cred.user.email;
    toast("Account created. Welcome!");
  } catch (err) {
    toast(friendlyError(err), true);
  }
});

$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await signInWithEmailAndPassword(auth, $("login-email").value.trim(), $("login-password").value);
  } catch (err) {
    toast(friendlyError(err), true);
  }
});

$("forgot-btn").onclick = async () => {
  const email = $("login-email").value.trim();
  if (!email) return toast("Type your email in the email box first.", true);
  try {
    await sendPasswordResetEmail(auth, email);
    toast("Password reset email sent.");
  } catch (err) {
    toast(friendlyError(err), true);
  }
};

$("logout-btn").onclick = () => signOut(auth);

// React to login / logout
onAuthStateChanged(auth, (user) => {
  currentUser = user;
  if (user) {
    $("auth-view").hidden = true;
    $("app-view").hidden = false;
    $("user-name").textContent = user.displayName || user.email;
    startListeners(user.uid);
  } else {
    stopListeners();
    categories = [];
    resources = [];
    resetResourceForm();
    $("app-view").hidden = true;
    $("auth-view").hidden = false;
    $("login-form").reset();
    $("register-form").reset();
  }
});

// ---------------------------------------------------------------------
// REAL-TIME LISTENERS (READ)
// Only documents where uid == current user (matches the Security Rules).
// ---------------------------------------------------------------------
function startListeners(uid) {
  stopListeners();

  unsubCategories = onSnapshot(
    query(collection(db, "categories"), where("uid", "==", uid)),
    (snap) => {
      categories = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => a.name.localeCompare(b.name));
      renderSidebar();
      renderCategorySelect();
      renderResources();
    },
    (err) => toast(friendlyError(err), true)
  );

  unsubResources = onSnapshot(
    query(collection(db, "resources"), where("uid", "==", uid)),
    (snap) => {
      resources = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        // newest first (pending server timestamps are null, treat as "now")
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? Date.now()) - (a.createdAt?.toMillis?.() ?? Date.now()));
      renderSidebar();
      renderResources();
    },
    (err) => toast(friendlyError(err), true)
  );
}

function stopListeners() {
  if (unsubCategories) unsubCategories();
  if (unsubResources) unsubResources();
  unsubCategories = null;
  unsubResources = null;
}

// ---------------------------------------------------------------------
// CATEGORIES - Create / Update / Delete
// ---------------------------------------------------------------------
$("category-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("category-name").value.trim();
  if (!name) return;
  if (categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
    return toast("That category already exists.", true);
  }
  try {
    await addDoc(collection(db, "categories"), {
      uid: currentUser.uid,
      name,
      createdAt: serverTimestamp()
    });
    $("category-name").value = "";
    toast("Category added.");
  } catch (err) {
    toast(friendlyError(err), true);
  }
});

async function renameCategory(cat) {
  const name = prompt("Rename category:", cat.name);
  if (name === null) return;
  const trimmed = name.trim();
  if (!trimmed || trimmed === cat.name) return;
  if (trimmed.length > 40) return toast("Name is too long (max 40).", true);
  try {
    await updateDoc(doc(db, "categories", cat.id), { name: trimmed });
    toast("Category renamed.");
  } catch (err) {
    toast(friendlyError(err), true);
  }
}

async function deleteCategory(cat) {
  const affected = resources.filter((r) => r.categoryId === cat.id);
  const msg = affected.length
    ? `Delete "${cat.name}"? ${affected.length} resource(s) will become Uncategorized.`
    : `Delete "${cat.name}"?`;
  if (!confirm(msg)) return;
  try {
    // Atomic: move affected resources to Uncategorized and delete the category together.
    const batch = writeBatch(db);
    affected.forEach((r) =>
      batch.update(doc(db, "resources", r.id), { categoryId: "", updatedAt: serverTimestamp() })
    );
    batch.delete(doc(db, "categories", cat.id));
    await batch.commit();
    if (filter.type === "category" && filter.categoryId === cat.id) filter = { type: "all", categoryId: null };
    toast("Category deleted.");
  } catch (err) {
    toast(friendlyError(err), true);
  }
}

// ---------------------------------------------------------------------
// RESOURCES - Create / Update / Delete / Bookmark
// ---------------------------------------------------------------------
$("resource-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = $("res-title").value.trim();
  const url = normalizeUrl($("res-url").value);
  const description = $("res-description").value.trim();
  const categoryId = $("res-category").value;

  if (!title) return toast("Title is required.", true);
  if (!url) return toast("Please enter a valid link (e.g. https://example.com).", true);

  try {
    if (editingId) {
      // UPDATE
      await updateDoc(doc(db, "resources", editingId), {
        title,
        url,
        description,
        categoryId,
        updatedAt: serverTimestamp()
      });
      toast("Resource updated.");
    } else {
      // CREATE
      await addDoc(collection(db, "resources"), {
        uid: currentUser.uid,
        title,
        url,
        description,
        categoryId,
        bookmarked: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      toast("Resource saved.");
    }
    resetResourceForm();
  } catch (err) {
    toast(friendlyError(err), true);
  }
});

$("res-cancel").onclick = resetResourceForm;

function startEdit(r) {
  editingId = r.id;
  $("form-title").textContent = "Edit resource";
  $("res-submit").textContent = "Update resource";
  $("res-cancel").hidden = false;
  $("res-title").value = r.title;
  $("res-url").value = r.url;
  $("res-description").value = r.description || "";
  $("res-category").value = categories.some((c) => c.id === r.categoryId) ? r.categoryId : "";
  $("resource-form").scrollIntoView({ behavior: "smooth", block: "start" });
  $("res-title").focus();
}

function resetResourceForm() {
  editingId = null;
  $("resource-form").reset();
  $("form-title").textContent = "Add a resource";
  $("res-submit").textContent = "Save resource";
  $("res-cancel").hidden = true;
}

async function toggleBookmark(r) {
  try {
    await updateDoc(doc(db, "resources", r.id), {
      bookmarked: !r.bookmarked,
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    toast(friendlyError(err), true);
  }
}

async function deleteResource(r) {
  if (!confirm(`Delete "${r.title}"?`)) return;
  try {
    await deleteDoc(doc(db, "resources", r.id));
    if (editingId === r.id) resetResourceForm();
    toast("Resource deleted.");
  } catch (err) {
    toast(friendlyError(err), true);
  }
}

// ---------------------------------------------------------------------
// RENDERING
// ---------------------------------------------------------------------
$("search").addEventListener("input", (e) => {
  searchTerm = e.target.value;
  renderResources();
});

function setFilter(type, categoryId = null) {
  filter = { type, categoryId };
  renderSidebar();
  renderResources();
}

function navItem(label, count, active, onClick, extras = []) {
  const li = el(
    "li",
    { className: "nav-item" + (active ? " active" : "") },
    el("span", { className: "nav-label", textContent: label }),
    el("span", { className: "badge", textContent: String(count) }),
    ...extras
  );
  li.addEventListener("click", onClick);
  return li;
}

function renderSidebar() {
  const filters = $("filter-list");
  filters.replaceChildren(
    navItem("All resources", resources.length, filter.type === "all", () => setFilter("all")),
    navItem(
      "⭐ Bookmarked",
      resources.filter((r) => r.bookmarked).length,
      filter.type === "bookmarked",
      () => setFilter("bookmarked")
    )
  );

  const list = $("category-list");
  list.replaceChildren();
  if (categories.length === 0) {
    list.append(el("li", { className: "muted", textContent: "No categories yet." }));
    return;
  }
  categories.forEach((cat) => {
    const count = resources.filter((r) => r.categoryId === cat.id).length;
    const rename = el("button", { className: "icon-btn", title: "Rename", textContent: "✏️" });
    const remove = el("button", { className: "icon-btn", title: "Delete", textContent: "🗑️" });
    rename.addEventListener("click", (e) => { e.stopPropagation(); renameCategory(cat); });
    remove.addEventListener("click", (e) => { e.stopPropagation(); deleteCategory(cat); });
    list.append(
      navItem(
        cat.name,
        count,
        filter.type === "category" && filter.categoryId === cat.id,
        () => setFilter("category", cat.id),
        [rename, remove]
      )
    );
  });
}

function renderCategorySelect() {
  const select = $("res-category");
  const previous = select.value;
  select.replaceChildren(el("option", { value: "", textContent: "Uncategorized" }));
  categories.forEach((c) => select.append(el("option", { value: c.id, textContent: c.name })));
  select.value = categories.some((c) => c.id === previous) ? previous : "";
}

function visibleResources() {
  const term = searchTerm.trim().toLowerCase();
  return resources.filter((r) => {
    if (filter.type === "bookmarked" && !r.bookmarked) return false;
    if (filter.type === "category" && r.categoryId !== filter.categoryId) return false;
    if (term) {
      const haystack = `${r.title} ${r.url} ${r.description || ""} ${categoryName(r.categoryId)}`.toLowerCase();
      if (!haystack.includes(term)) return false;
    }
    return true;
  });
}

function renderResources() {
  const container = $("resource-list");
  const items = visibleResources();
  $("count").textContent = `${items.length} resource${items.length === 1 ? "" : "s"}`;
  container.replaceChildren();

  if (items.length === 0) {
    container.append(
      el("div", {
        className: "empty",
        textContent: resources.length === 0
          ? "No resources yet. Add your first study link above!"
          : "No resources match your filter or search."
      })
    );
    return;
  }

  items.forEach((r) => {
    const star = el("button", {
      className: "star" + (r.bookmarked ? " on" : ""),
      title: r.bookmarked ? "Remove bookmark" : "Bookmark",
      textContent: r.bookmarked ? "★" : "☆"
    });
    star.addEventListener("click", () => toggleBookmark(r));

    const edit = el("button", { className: "btn small", textContent: "Edit" });
    edit.addEventListener("click", () => startEdit(r));
    const del = el("button", { className: "btn small danger", textContent: "Delete" });
    del.addEventListener("click", () => deleteResource(r));

    const body = el(
      "div",
      { className: "resource-body" },
      el("a", { className: "resource-title", href: r.url, target: "_blank", rel: "noopener noreferrer", textContent: r.title }),
      el("div", { className: "resource-url", textContent: r.url })
    );
    if (r.description) body.append(el("p", { className: "resource-desc", textContent: r.description }));
    body.append(el("span", { className: "tag", textContent: categoryName(r.categoryId) }));

    container.append(
      el("article", { className: "resource" }, star, body, el("div", { className: "resource-actions" }, edit, del))
    );
  });
}
