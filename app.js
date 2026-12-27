"use strict";
const $ = (id) => document.getElementById(id);
let token = "",
  me = null,
  demo = false,
  signup = false,
  editing = null,
  selected = null,
  personId = null,
  mediaURL,
  link,
  busy = false;
let classroomId;
const modal = $("modal");
function text(id, value) {
  $(id).textContent = value;
}
function show(id, yes = true) {
  $(id).hidden = !yes;
}
function message(s) {
  const target = modal.open ? "error" : "status";
  text(target, s);
  show(target, !!s);
  if (s && !modal.open) $("status").scrollIntoView({ block: "nearest" });
}
async function run(fn) {
  if (busy) return;
  busy = true;
  message("");
  try {
    await fn();
  } catch (e) {
    message(e.message);
  } finally {
    busy = false;
  }
}
function on(id, fn, event = "click") {
  $(id).addEventListener(event, (e) => {
    e.preventDefault();
    run(fn);
  });
}
function node(tag, value, cls) {
  const n = document.createElement(tag);
  if (value != null) n.textContent = value;
  if (cls) n.className = cls;
  return n;
}
function button(label, fn, cls = "light") {
  const b = node("button", label, cls);
  b.type = "button";
  b.onclick = () => run(fn);
  return b;
}
async function api(path, method = "GET", data) {
  const headers = {};
  if (classroomId) headers["X-Classroom"] = classroomId;
  if (token) headers.Authorization = "Bearer " + token;
  const raw = data instanceof File;
  if (data != null)
    headers["Content-Type"] = raw ? data.type : "application/json";
  const res = await fetch(window.VAULT_API + "/api/" + path, {
    method,
    headers,
    body: raw ? data : JSON.stringify(data),
  });
  if (res.ok && path.endsWith("/media") && method === "GET") return res.blob();
  const result = await res
    .json()
    .catch(() => ({ error: "Check the API address." }));
  if (!res.ok || result.error) {
    if (res.status === 401 && token) logout();
    throw Error(result.error || "Request failed.");
  }
  return result;
}
function close() {
  modal.close();
  if (mediaURL) URL.revokeObjectURL(mediaURL);
  mediaURL = null;
  $("player").replaceChildren();
  $("media").replaceChildren();
}
function dialog(id, title) {
  for (const pane of ["editor", "contactForm", "people", "read", "letters"])
    show(pane, pane === id);
  text("modalTitle", title);
  show("error", false);
  if (!modal.open) modal.showModal();
}
$("close").onclick = close;
modal.oncancel = close;
function mode(create) {
  signup = create;
  text(
    "authHeading",
    create
      ? "Create account"
      : link?.purpose === "claim"
        ? "Sign in to claim your message"
        : "Sign in",
  );
  text("submitAuth", create ? "Create account" : "Sign in");
  text("switchAuth", create ? "Sign in" : "Create account");
  $("password").autocomplete = create ? "new-password" : "current-password";
  show("forgot", !create);
  show("quick", demo && !create);
}
function logout() {
  close();
  token = "";
  me = null;
  editing = null;
  selected = null;
  personId = null;
  for (const id of ["home", "admin", "logout", "received", "action"])
    show(id, false);
  for (const id of [
    "list",
    "users",
    "inbox",
    "persons",
    "body",
    "who",
    "metrics",
    "contact",
    "forTitle",
    "modalTitle",
  ])
    $(id).replaceChildren();
  for (const f of document.forms) f.reset();
  show("welcome");
  mode(false);
}
on("logout", () => {
  link = null;
  logout();
  message("Signed out.");
});
on("switchAuth", () => mode(!signup));
on("forgot", async () =>
  message((await api("forgot", "POST", { email: $("email").value })).message),
);
async function login(email, password) {
  const result = await api("login", "POST", { email, password });
  token = result.token;
  $("password").value = "";
  let notice = "";
  if (link?.purpose === "claim") {
    try {
      await api("claim", "POST", { code: link.code });
      link = null;
      notice = "Message claimed. Find it under Received messages.";
    } catch (e) {
      logout();
      throw e;
    }
  }
  await dashboard();
  if (notice) {
    message(notice);
    $("received").scrollIntoView({ block: "nearest" });
  }
}
on(
  "auth",
  async () => {
    const email = $("email").value,
      password = $("password").value;
    if (!signup) return login(email, password);
    const data = await api("register", "POST", { email, password });
    $("password").value = "";
    mode(false);
    message(data.message);
  },
  "submit",
);
for (const b of document.querySelectorAll("[data-user]"))
  b.onclick = () =>
    run(() => login(b.dataset.user + "@example.test", "VaultDemo2026!"));
const date = (d) =>
  new Date(d).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
async function dashboard() {
  me = await api("me");
  show("welcome", false);
  show("logout");
  text("who", me.email);
  text("myVault", "Show my personal vault");
  show("admin", me.role === "admin");
  show("home", me.role !== "admin");
  if (me.role === "admin") await admin();
  else await myVault();
}
async function myVault() {
  me = await api("me");
  const locked = !!me.released_at;
  show("home");
  show("checkin", !locked);
  show("compose", !locked);
  show("settings", !locked);
  show("advance", demo && !locked && me.accepted && !me.alarm_at);
  text(
    "state",
    locked ? "RELEASED" : me.alarm_at ? "CONTACT ALERTED" : "CHECK-IN",
  );
  text(
    "next",
    locked
      ? "Released on " + date(me.released_at)
      : me.alarm_at
        ? "Check-in overdue"
        : "Check in by " + date(me.due),
  );
  text(
    "last",
    locked
      ? "Your messages are now read-only."
      : me.alarm_at
        ? "Check in to cancel the pending release."
        : "Last check-in on " +
          date(me.checked_at) +
          " · Every " +
          me.days +
          " days",
  );
  text("contact", me.confirmer || "Choose a trusted contact");
  text(
    "verified",
    !me.confirmer
      ? "Set a contact to enable alerts."
      : me.accepted
        ? "Invitation accepted"
        : "Awaiting acceptance. Save again to resend.",
  );
  const own = await api("legacies"),
    received = await api("received");
  $("list").replaceChildren();
  $("inbox").replaceChildren();
  show("received", received.length > 0);
  if (!own.length)
    $("list").append(
      node("p", "No messages yet. Choose New message to write your first one."),
    );
  for (const r of own) {
    const sub =
      (r.mime ? r.mime.split("/")[0] : "Letter") +
      " · " +
      (r.total
        ? r.total + " recipient" + (r.total == 1 ? "" : "s")
        : "Unassigned") +
      " · " +
      date(r.updated_at);
    const buttons = [
      button("Read", () => read(r)),
      button("Recipients", () => people(r)),
    ];
    if (!locked)
      buttons.push(
        button("Edit", () => edit(r)),
        button(
          "Delete",
          async () => {
            if (!confirm("Delete this message, attachment and recipients?"))
              return;
            await api("legacies/" + r.id, "DELETE");
            await myVault();
          },
          "delete",
        ),
      );
    item("list", r.title, sub, buttons);
  }
  for (const r of received)
    item("inbox", r.title, "From " + r.writer, [button("Read", () => read(r))]);
}
function item(parent, title, sub, buttons) {
  const row = node("div", null, "item"),
    info = node("div"),
    actions = node("div", null, "row");
  info.append(node("strong", title), node("p", sub));
  actions.append(...buttons);
  row.append(info, actions);
  $(parent).append(row);
}
async function admin() {
  const data = await api("admin/overview");
  $("metrics").replaceChildren();
  $("users").replaceChildren();
  for (const [key, label] of Object.entries({
    accounts: "Accounts",
    legacies: "Messages",
    recipients: "Recipient links",
    queued: "Pending emails",
  })) {
    const box = node("div", label, "card");
    box.append(node("strong", data[key]));
    $("metrics").append(box);
  }
  for (const user of data.users) {
    const tr = node("tr");
    for (const value of [
      user.email,
      user.role,
      user.released_at
        ? "Released"
        : user.alarm_at
          ? "Overdue"
          : user.accepted
            ? "Active"
            : "Setup pending",
      date(user.created_at),
    ])
      tr.append(node("td", value));
    $("users").append(tr);
  }
}
on("refresh", admin);
on("myVault", async () => {
  if ($("home").hidden) {
    await myVault();
    text("myVault", "Hide my personal vault");
  } else {
    show("home", false);
    text("myVault", "Show my personal vault");
  }
});
on("checkin", async () => {
  await api("checkin", "POST");
  await myVault();
  message("Checked in. Pending confirmation links have been cancelled.");
});
on("advance", async () => {
  await api("demo/advance", "POST");
  await myVault();
  message(
    me.alarm_at
      ? "Open Demo inbox to review the alert."
      : "Add a recipient to a message first.",
  );
});
on("settings", () => {
  $("address").value = me.confirmer || "";
  $("days").value = me.days;
  dialog("contactForm", "Trusted contact");
});
on(
  "contactForm",
  async () => {
    await api("contact", "PUT", {
      email: $("address").value.trim(),
      days: Number($("days").value),
    });
    close();
    await myVault();
    message("Contact settings saved.");
  },
  "submit",
);
async function media(r, target) {
  if (!r.mime) return;
  const blob = await api("legacies/" + r.id + "/media");
  if (!modal.open) return;
  const player = node(r.mime.split("/")[0]);
  player.controls = true;
  player.src = mediaURL = URL.createObjectURL(blob);
  $(target).replaceChildren(player);
}
async function read(r) {
  dialog("read", r.title);
  text("body", r.message);
  await media(r, "media");
}
async function edit(r = {}) {
  editing = r.id;
  $("editor").reset();
  $("title").value = r.title || "";
  $("message").value = r.message || "";
  show("removeMedia", !!r.mime);
  dialog("editor", editing ? "Edit message" : "New message");
  await media(r, "player");
}
on("compose", () => edit());
on("removeMedia", async () => {
  if (!confirm("Remove the saved attachment now?")) return;
  await api("legacies/" + editing + "/media", "DELETE");
  $("player").replaceChildren();
  show("removeMedia", false);
  await myVault();
});
on(
  "editor",
  async () => {
    const file = $("file").files[0];
    if (file && file.size > 5242880) throw Error("Maximum file size is 5 MB.");
    const fresh = !editing;
    const data = await api(
      "legacies" + (fresh ? "" : "/" + editing),
      fresh ? "POST" : "PUT",
      { title: $("title").value, message: $("message").value },
    );
    if (fresh) editing = data.id;
    if (file)
      try {
        await api("legacies/" + editing + "/media", "PUT", file);
      } catch (e) {
        await myVault();
        throw Error("Text saved. Attachment failed. " + e.message);
      }
    const saved = { id: editing, title: $("title").value };
    close();
    await myVault();
    if (fresh) await people(saved);
    else message("Message saved.");
  },
  "submit",
);
function clearPerson() {
  personId = null;
  $("person").reset();
  text("savePerson", "Add recipient");
}
on("clearPerson", clearPerson);
async function people(r) {
  selected = r;
  clearPerson();
  text("forTitle", r.title);
  show("person", !me.released_at);
  $("persons").replaceChildren();
  dialog("people", "Recipients");
  const rows = await api("legacies/" + r.id + "/beneficiaries");
  if (!rows.length)
    text("persons", "This message stays unassigned until you add a recipient.");
  for (const p of rows)
    item(
      "persons",
      p.name,
      p.email + (p.claimed_by ? " · Claimed" : ""),
      me.released_at
        ? []
        : [
            button("Edit", () => {
              personId = p.id;
              $("name").value = p.name;
              $("recipient").value = p.email;
              text("savePerson", "Save changes");
            }),
            button(
              "Delete",
              async () => {
                if (confirm("Remove recipient?")) {
                  await api("beneficiaries/" + p.id, "DELETE");
                  await people(r);
                  await myVault();
                }
              },
              "delete",
            ),
          ],
    );
}
on(
  "person",
  async () => {
    await api(
      personId
        ? "beneficiaries/" + personId
        : "legacies/" + selected.id + "/beneficiaries",
      personId ? "PUT" : "POST",
      { name: $("name").value, email: $("recipient").value },
    );
    await people(selected);
    await myVault();
  },
  "submit",
);
on("demoMail", async () => {
  const mail = await api("demo/mail");
  dialog("letters", "Demo inbox");
  text(
    "letters",
    mail.length
      ? "Fictional accounts only. Select an invitation to switch roles."
      : "No active invitations.",
  );
  for (const m of mail) {
    const a = node("a", m.subject);
    a.href = m.url;
    a.onclick = (e) => {
      e.preventDefault();
      close();
      openLink(new URL(m.url).hash);
    };
    $("letters").append(a, node("p", "To " + m.to + " · Writer " + m.writer));
  }
});
function openLink(hash) {
  link = null;
  logout();
  message("");
  const [purpose, code] = hash.slice(1).split("=");
  if (!code) return;
  link = { purpose, code };
  if (purpose === "claim") {
    mode(false);
    return;
  }
  const options = {
    accept: [
      "Trusted contact invitation",
      "Accept only if you know the writer and agree to review missed check-ins.",
      "Accept invitation",
    ],
    confirm: [
      "Review missed check-in",
      "Confirm death only if you are certain. This permanently releases every assigned message to its recipients. If unsure, cancel.",
      "Confirm death and release",
    ],
    verify: [
      "Verify email",
      "Confirm this address to activate your account.",
      "Verify email",
    ],
    reset: [
      "Reset password",
      "Enter a new password with at least 10 characters.",
      "Change password",
    ],
  };
  if (!Object.hasOwn(options, purpose)) {
    link = null;
    return;
  }
  const [heading, detail, label] = options[purpose];
  show("welcome", false);
  show("action");
  show("newPw", purpose === "reset");
  show("alive", purpose === "confirm");
  text("actionHeading", heading);
  text("detail", detail);
  text("proceed", label);
}
async function finish(decision, approved = false) {
  if (classroomId && link.purpose === "confirm" && decision === "release" && !approved) {
    dialog("letters", "Release the test messages?");
    $("letters").replaceChildren(
      node("p", "This will lock the fictional writer’s vault and put claim links in this session’s Demo inbox. You cannot undo this release."),
      button("Cancel", () => close()),
      button("Release test messages", async () => {
        close();
        await finish("release", true);
      }, "primary"),
    );
    return;
  }
  if (
    !approved &&
    link.purpose === "confirm" &&
    decision === "release" &&
    !confirm("Confirm the writer has died? This cannot be reversed.")
  )
    return;
  if (link.purpose === "reset")
    await api("reset", "POST", {
      code: link.code,
      password: $("resetPw").value,
    });
  else await api("action", "POST", { ...link, decision });
  link = null;
  logout();
  message("Done. You can now sign in.");
}
on("linkForm", () => finish("release"), "submit");
on("alive", () => finish("alive"));
on("cancelAction", () => openLink(""));
const fragment = location.hash;
history.replaceState(null, "", location.pathname);
window.addEventListener("hashchange", () => {
  const h = location.hash;
  history.replaceState(null, "", location.pathname);
  openLink(h);
});
run(async () => {
  try {
    text("status", "Connecting to Legacy Vault… The free server may take a minute to wake up.");
    show("status");
    const health = await api("health");
    demo = health.demo;
    if (health.classroom) {
      classroomId = crypto.randomUUID();
      const notice = node("p", "Classroom sandbox · Fictional data only. Use .test addresses and a made-up password. Reloading starts a new session. Mail stays in Demo inbox.", "note");
      $("welcome").before(notice);
    }
  } catch {
    message("Could not reach the Legacy Vault server. Check the connection, then reload this page.");
    $("status").after(button("Retry connection", () => location.reload()));
    return;
  }
  message("");
  show("demoMail", demo);
  text(
    "footer",
    classroomId ? "Temporary MySQL session · Resets after 20 idle minutes or when the server restarts." : demo
      ? "Classroom demo · Fictional data only · All changes reset when the server stops."
      : "Legacy Vault · CSCI426 · Use fictional information only.",
  );
  openLink(fragment);
});
