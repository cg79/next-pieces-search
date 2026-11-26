"use client";
import { useState } from "react";
import Tabs, { Tab } from "./tabs";
const common = (
  <>
    <li>
      Rulează <code>claude auth login</code> și alege „Claude account”.
    </li>
    <li>Autentifică-te în browser cu contul Claude (Pro sau Max).</li>
    <li>
      Verifică cu <code>claude auth status</code>, apoi reîncarcă pagina.
    </li>
  </>
);
export default function ClaudeInstructions() {
  const [index, setIndex] = useState(0);
  return (
    <Tabs tabIndex={index} tabIndexChanged={setIndex} idPrefix="claude-os">
      <Tab title="Mac">
        <ol>
          <li>
            Deschide Terminal și instalează Claude Code:{" "}
            <code>curl -fsSL https://claude.ai/install.sh | bash</code>
          </li>
          {common}
        </ol>
      </Tab>
      <Tab title="Windows">
        <ol>
          <li>
            Deschide PowerShell și instalează Claude Code:{" "}
            <code>irm https://claude.ai/install.ps1 | iex</code>
          </li>
          {common}
        </ol>
      </Tab>
    </Tabs>
  );
}
