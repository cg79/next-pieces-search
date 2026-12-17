"use client";
import { useState } from "react";
import SoloCatalog from "./solo-catalog";
export default function VinTab({ code }: { code: string }) {
  const [vin, setVin] = useState("");
  return (
    <section className="card">
      <h2>VIN</h2>
      <label>VIN<input maxLength={200} value={vin} onChange={(e) => setVin(e.target.value)} /></label>
      <SoloCatalog mode="vin" code={code} vin={vin} />
    </section>
  );
}
