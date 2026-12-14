import React, { useState, useRef, useEffect } from "react";
import { useAuth } from "./AuthContext";
import UserAvatar from "../components/UserAvatar";

const STS = `
  .pa-modal-backdrop {
    position: fixed; inset: 0; z-index: 500;
    background: rgba(5,5,10,0.72); backdrop-filter: blur(6px);
    display: flex; align-items: center; justify-content: center;
    padding: 20px;
  }
  .pa-modal {
    width: 100%; max-width: 340px;
    background: linear-gradient(180deg, #16161f, #0e0e16);
    border: 1px solid rgba(255,255,255,.1); border-radius: 18px;
    padding: 22px; box-shadow: 0 30px 80px rgba(0,0,0,.6);
    animation: paIn .25s ease;
  }
  @keyframes paIn { from{opacity:0; transform:translateY(14px) scale(.97);} to{opacity:1; transform:none;} }
  .pa-head { display:flex; align-items:center; justify-content:space-between; margin-bottom:18px; }
  .pa-title { font-family:'Press Start 2P',cursive; font-weight:400; font-size:12px; color:#f2f0ec; letter-spacing:1px; }
  .pa-close { background:none; border:1px solid rgba(255,255,255,.12); color:#a0a0b4; border-radius:10px; width:40px; height:40px; display:grid; place-items:center; cursor:pointer; }
  .pa-close:hover { color:#fff; border-color:rgba(255,255,255,.3); }
  .pa-profile { display:flex; align-items:center; gap:14px; margin-bottom:20px; }
  .pa-avatar {
    width:64px; height:64px; border-radius:50%; flex-shrink:0;
    display:flex; align-items:center; justify-content:center;
    font-size:24px; font-weight:800; color:#00e5a0;
    background:linear-gradient(135deg,#0f3d2e,#155c45);
    box-shadow:inset 0 0 0 2px rgba(255,255,255,.08);
  }
  .pa-identity { min-width:0; }
  .pa-name-view { font-family:'Orbitron',sans-serif; font-size:15px; font-weight:800; color:#f2f0ec; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .pa-badge { font-family:'Space Mono',monospace; font-size:11px; margin-top:4px; letter-spacing:1px; }
  .pa-badge-google { color:#7aa7ff; }
  .pa-badge-anon { color:#64d96a; }
  .pa-label { display:block; font-family:'Space Mono',monospace; font-size:11px; color:#a0a0b4; text-transform:uppercase; letter-spacing:1.5px; margin-bottom:8px; }
  .pa-input {
    width:100%; background:rgba(7,7,12,.7); border:1px solid #2a2a35;
    border-radius:10px; color:#f2f0ec; font-family:'Space Mono',monospace;
    font-size:16px; padding:11px 12px; outline:none; margin-bottom:6px; min-height:44px;
  }
  .pa-input:focus:not(:disabled){ border-color:#00e5a0; box-shadow:0 0 0 3px rgba(0,229,160,.15); }
  .pa-input:disabled {
    opacity:.45; cursor:not-allowed; color:#7a7a92;
    background:rgba(30,30,40,.4);
  }
  .pa-btn {
    width:100%; display:block; padding:12px; min-height:44px; border-radius:10px; border:none;
    font-family:'Orbitron',sans-serif; font-size:12px; font-weight:700; cursor:pointer;
    transition:filter .15s, transform .1s;
  }
  .pa-btn:active{ transform:scale(.98); }
  .pa-btn-google { background:linear-gradient(120deg,#4285F4,#2b7ae9); color:#fff; margin-bottom:8px; }
  .pa-btn-save { background:linear-gradient(120deg,#00e5a0,#25c089); color:#052; margin-bottom:8px; }
  .pa-btn-google:disabled, .pa-btn-save:disabled { opacity:.5; cursor:not-allowed; }
  .pa-btn-ghost { background:rgba(255,255,255,.04); color:#e05c5c; border:1px solid rgba(224,92,92,.3); }
  .pa-hint { font-family:'Space Mono',monospace; font-size:11px; color:#8a8aa2; margin-bottom:12px; text-align:right; }
  .pa-modal :focus-visible { outline:2px solid #00e5a0; outline-offset:2px; }
  .pa-btn:hover:not(:disabled) { filter:brightness(1.08); }
  .pa-btn-ghost:disabled { opacity:.5; cursor:not-allowed; }
  @media (prefers-reduced-motion: reduce) { .pa-modal { animation:none; } }
  .pa-err { font-family:'Space Mono',monospace; font-size:11px; color:#ff7676; margin:10px 0 0; text-align:center; }
  .pa-success { font-family:'Space Mono',monospace; font-size:11px; color:#64d96a; margin:10px 0 0; text-align:center; }
  .pa-note { font-family:'Space Mono',monospace; font-size:11px; color:#8a8aa2; line-height:1.6; margin-top:16px; text-align:center; }
`;

/* Khớp với database.rules.json (users/$uid/name ≤ 40) */
const NAME_MAX = 40;

export default function SettingsPanel({ onClose }) {
  const { displayName, avatar, isGoogle, updateDisplayName, signInWithGoogle, signOutToAnonymous } = useAuth();
  const [draft, setDraft] = useState(displayName);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [signing, setSigning] = useState(false);
  const modalRef = useRef(null);
  const inputRef = useRef(null);

  /* Dialog: focus vào ô nhập khi mở, giữ Tab trong modal, Esc để đóng,
     trả focus về nút đã mở modal khi đóng */
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => {
    const opener = document.activeElement;
    inputRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); onCloseRef.current(); return; }
      if (e.key !== "Tab" || !modalRef.current) return;
      const items = modalRef.current.querySelectorAll("button:not(:disabled), input:not(:disabled)");
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  React.useEffect(() => {
    if (!document.getElementById("pa-styles")) {
      const el = document.createElement("style");
      el.id = "pa-styles";
      el.textContent = STS;
      document.head.appendChild(el);
    }
    return () => document.getElementById("pa-styles")?.remove();
  }, []);

  async function handleSave() {
    if (!draft.trim()) return setErr("Tên không được để trống — hãy nhập ít nhất 1 ký tự.");
    setErr(""); setSaving(true);
    try {
      await updateDisplayName(draft);
      setOk("✓ Đã lưu tên hiển thị");
      setTimeout(() => setOk(""), 1500);
    } catch { setErr("Lưu thất bại — kiểm tra kết nối mạng rồi thử lại."); }
    setSaving(false);
  }

  async function handleGoogle() {
    setSigning(true); setErr("");
    try { await signInWithGoogle(); } catch { setErr("Đăng nhập Google thất bại — thử lại, hoặc kiểm tra trình duyệt có chặn popup không."); }
    setSigning(false);
  }

  async function handleSignOut() {
    setSigning(true); setErr("");
    try { await signOutToAnonymous(); } catch { setErr("Đăng xuất thất bại!"); }
    setSigning(false);
  }

  return (
    <div className="pa-modal-backdrop" onClick={onClose}>
      <div
        className="pa-modal"
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pa-title"
        onClick={e => e.stopPropagation()}
      >
        <div className="pa-head">
          <h2 className="pa-title" id="pa-title">Cài đặt</h2>
          <button className="pa-close" onClick={onClose} aria-label="Đóng cài đặt">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" focusable="false">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="pa-profile">
          <UserAvatar name={displayName} avatar={avatar} className="pa-avatar" />
          <div className="pa-identity">
            <div className="pa-name-view">{displayName || "Người chơi ẩn danh"}</div>
            <div className={`pa-badge ${isGoogle ? "pa-badge-google" : "pa-badge-anon"}`}>
              {isGoogle ? "● GOOGLE ACCOUNT" : "● ANONYMOUS"}
            </div>
          </div>
        </div>

        <label className="pa-label" htmlFor="pa-name-input">Tên hiển thị</label>
        <input
          id="pa-name-input"
          ref={inputRef}
          className="pa-input"
          value={draft}
          maxLength={NAME_MAX}
          autoComplete="nickname"
          aria-describedby="pa-name-hint"
          aria-invalid={err ? true : undefined}
          onChange={e => { setDraft(e.target.value); if (err) setErr(""); }}
          placeholder="Nhập tên hiển thị..."
          onKeyDown={e => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (e.nativeEvent.isComposing || e.keyCode === 229) return; // đang gõ bộ gõ tiếng Việt (IME)
            handleSave();
          }}
        />
        <div className="pa-hint" id="pa-name-hint">{draft.length}/{NAME_MAX}</div>
        <button className="pa-btn pa-btn-save" onClick={handleSave} disabled={saving}>
          {saving ? "Đang lưu..." : "Lưu tên"}
        </button>

        {isGoogle ? (
          <button className="pa-btn pa-btn-ghost" onClick={handleSignOut} disabled={signing}>
            {signing ? "Đang đăng xuất..." : "Đăng xuất (chơi ẩn danh)"}
          </button>
        ) : (
          <button className="pa-btn pa-btn-google" onClick={handleGoogle} disabled={signing}>
            {signing ? "Đang đăng nhập..." : "Đăng nhập bằng Google"}
          </button>
        )}

        {err && <p className="pa-err" role="alert">{err}</p>}
        <p className="pa-success" role="status" aria-live="polite">{ok}</p>
        <p className="pa-note">
          Không đăng nhập bạn vẫn chơi được (ẩn danh).<br />
          Đăng nhập Google để đồng bộ tên &amp; ảnh đại diện.
        </p>
      </div>
    </div>
  );
}
