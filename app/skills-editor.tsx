"use client";
import { useEffect, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
type Skill = { name: string; content: string };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 64);
export default function SkillsEditor({ code, initial }: { code: string; initial: Skill[] }) {
  const [skills, setSkills] = useState(initial);
  const [current, setCurrent] = useState<string | null>(initial[0]?.name ?? null);
  const [fresh, setFresh] = useState("");
  const [message, setMessage] = useState("");
  const editor = useEditor({
    extensions: [StarterKit, Markdown],
    content: initial[0]?.content ?? "",
    contentType: "markdown",
    immediatelyRender: false,
  });
  useEffect(() => {
    const skill = skills.find((s) => s.name === current);
    if (editor && skill) editor.commands.setContent(skill.content, { contentType: "markdown" });
    // ponytail: reload only on selection change, so a save does not reset the cursor
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, editor]);
  const add = () => {
    const name = slug(fresh);
    if (!name) return;
    if (!skills.some((s) => s.name === name)) setSkills([...skills, { name, content: `# ${fresh.trim()}\n\n` }].sort((a, b) => a.name.localeCompare(b.name)));
    setCurrent(name);
    setFresh("");
    setMessage("");
  };
  const save = async () => {
    if (!editor || !current) return;
    const res = await fetch("/api/skills", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Parts-Local-Code": code },
      body: JSON.stringify({ name: current, content: editor.getMarkdown() }),
    });
    const data = await res.json();
    if (res.ok) setSkills(data);
    setMessage(res.ok ? "Salvat." : "Nu s-a putut salva.");
  };
  return (
    <div className="skills">
      <aside>
        {skills.map((s) => (
          <button key={s.name} type="button" className={s.name === current ? "active" : ""} onClick={() => { setCurrent(s.name); setMessage(""); }}>
            {s.name}.md
          </button>
        ))}
        <form onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input aria-label="Skill nou" placeholder="skill nou" value={fresh} onChange={(e) => setFresh(e.target.value)} />
          <button type="submit">Adaugă</button>
        </form>
      </aside>
      <div className="skills-main">
        {current ? (
          <>
            <EditorContent editor={editor} className="skills-editor" />
            <div className="actions">
              <button type="button" onClick={save}>Salvează</button>
              <span className="note">{message}</span>
            </div>
          </>
        ) : (
          <p className="note">Nu există skilluri. Adaugă unul în stânga.</p>
        )}
      </div>
    </div>
  );
}
