import React, { useState, useRef, useEffect } from "react";
import { useAuth } from "./AuthContext";
import UserAvatar from "../components/UserAvatar";

const STS = `
  .pa-modal-backdrop { position: fixed; inset: 0; z-index: 500; background: rgba(7,7,15,.8); display: flex; align-items: center; justify-content: center; padding: 16px; }
  .pa-modal, .pa-close, .pa-avatar, .pa-input, .pa-btn, .pa-err {
    --fc: #353a5c; --glow: 0 0 0 transparent; border: 0;
    box-shadow: 0 -3px 0 var(--fc), 0 3px 0 var(--fc), -3px 0 0 var(--fc), 3px 0 0 var(--fc), var(--glow);
  }
  .pa-modal {
    --px-ink: #07070f; --px-dim: #b9bfdc; --px-acc: #ffc83d; --fc: #5b3fa8; --glow: 0 0 40px rgba(140,84,255,.35);
    width: 100%; max-width: 380px; max-height: 100%; overflow: auto; padding: 20px; color: #fff; background: #181a2c;
    font-family: 'VT323', ui-monospace, monospace; font-size: 20px; line-height: 1.2; letter-spacing: 0; animation: paIn .2s steps(4);
  }
  @keyframes paIn { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
  .pa-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
  .pa-title { font-size: 30px; font-weight: 400; line-height: 1; color: var(--px-acc); }
  .pa-close { width: 44px; height: 44px; display: grid; place-items: center; color: #fff; background: #262a46; cursor: pointer; }
  .pa-close:hover { background: #333860; }
  .pa-profile { display: flex; align-items: center; gap: 14px; margin-bottom: 18px; }
  .pa-avatar { width: 72px; height: 72px; flex: none; display: grid; place-items: center; font-size: 40px; color: var(--px-ink); background: var(--px-acc); }
  .pa-identity { min-width: 0; }
  .pa-name-view { font-size: 26px; line-height: 1.1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pa-badge { color: var(--px-dim); }
  .pa-label { display: block; color: var(--px-dim); margin-bottom: 4px; }
  .pa-input { width: 100%; min-height: 48px; padding: 6px 12px; font: inherit; font-size: 22px; color: #fff; background: #0d0e1a; border-radius: 0; outline: none; }
  .pa-input::placeholder { color: #97a1bf; }
  .pa-input:focus { --fc: var(--px-acc); }
  .pa-hint { margin: 2px 0 10px; text-align: right; color: var(--px-dim); }
  .pa-btn { display: block; width: 100%; min-height: 48px; padding: 8px 16px; margin-bottom: 14px; font: inherit; font-size: 22px; color: #fff; background: #262a46; cursor: pointer; }
  .pa-btn:hover:not(:disabled) { background: #333860; }
  .pa-btn:active:not(:disabled) { transform: translateY(3px); }
  .pa-btn:disabled { opacity: .5; cursor: not-allowed; }
  .pa-btn-save { color: var(--px-ink); background: var(--px-acc); --fc: #a87400; }
  .pa-btn-save:hover:not(:disabled) { background: #ffce52; }
  .pa-btn-ghost { background: #4a1626; --fc: #a03350; }
  .pa-btn-ghost:hover:not(:disabled) { background: #66203a; }
  .pa-modal :focus-visible { outline: 3px solid #fff; outline-offset: 5px; }
  .pa-err { margin-top: 8px; padding: 6px 10px; background: #4a1626; --fc: #a03350; }
  .pa-success { margin-top: 6px; text-align: center; color: #d7ec7a; }
  .pa-note { margin-top: 10px; color: var(--px-dim); }
  @media (prefers-reduced-motion: reduce) { .pa-modal { animation: none; } }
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
            <svg width="18" height="18" viewBox="0 0 9 9" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
              <path d="M0 0h2v1h1v1h1v1h1v-1h1v-1h1v-1h2v2h-1v1h-1v1h-1v1h1v1h1v1h1v2h-2v-1h-1v-1h-1v-1h-1v1h-1v1h-1v1h-2v-2h1v-1h1v-1h1v-1h-1v-1h-1v-1h-1z" />
            </svg>
          </button>
        </div>

        <div className="pa-profile">
          <UserAvatar name={displayName} avatar={avatar} className="pa-avatar" />
          <div className="pa-identity">
            <div className="pa-name-view">{displayName || "Người chơi ẩn danh"}</div>
            <div className="pa-badge">
              {isGoogle ? "Tài khoản Google" : "Đang chơi ẩn danh"}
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
