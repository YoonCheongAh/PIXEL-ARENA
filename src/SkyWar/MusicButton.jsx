import { useState } from "react";
import { NoteIcon } from "./SkyWarArt";
import { MUSIC_LEVELS, musicLevel, nextMusicLevel } from "./skyWarMusic";

/** Nút nhạc nền: mỗi lần bấm chuyển Tắt → Nhỏ → Vừa → To */
export default function MusicButton({ className = "" }) {
  const [level, setLevel] = useState(musicLevel);
  const label = `Nhạc nền: ${MUSIC_LEVELS[level].name}`;
  return (
    <button type="button" className={`sw-icon-btn ${className}`} onClick={() => setLevel(nextMusicLevel())}
      title={`${label}. Bấm để đổi.`} aria-label={`${label}. Bấm để đổi`}>
      <NoteIcon level={level} />
    </button>
  );
}
