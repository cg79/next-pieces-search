export interface SoloUsage {
  plan: string | null;
  limit: number | null;
  remaining: number | null;
  charged: number | null;
}
export interface SoloVehicle {
  vin: string;
  manufacturer: string;
  model: string;
  year: string;
  engineCode: string;
  transmission: string;
  body: string;
  market: string;
  steering: string;
  productionMonth: string;
  productionStart: string;
  productionEnd: string;
  modelCode: string;
  specificationStatus: string;
  catalogueResolutionStatus: string;
  catalogueRelease: string;
  catalogueAvailable: boolean;
  source: string;
}
export interface SoloPart {
  code: string;
  name: string;
  figure: string;
  callout: string;
  quantity: string;
  remark: string;
  fitment: "vin-confirmed" | "catalogue-candidate";
  matchType: string;
  nameRo?: string;
  notesRo?: string;
  productionStart?: string;
  productionEnd?: string;
  conditionCode?: string;
  conditions?: SoloCondition[];
}
export interface SoloDecodeResult { vehicle: SoloVehicle; usage: SoloUsage; fetchedAt: string; }
export interface SoloSearchResult {
  vin: string;
  query: string;
  translatedQuery?: string;
  parts: SoloPart[];
  total: number;
  usage: SoloUsage;
  fetchedAt: string;
}

export interface SoloCondition { label: string; value: string; }
export interface SoloDiagramSummary { id: string; name: string; nameRo?: string; section: string; }
export interface SoloDiagramsResult { vin: string; diagrams: SoloDiagramSummary[]; total: number; usage: SoloUsage; fetchedAt: string; }
export interface SoloDiagramResult {
  vin: string; id: string; name: string; nameRo?: string; description: string;
  source: string; release: string; imageAvailable: boolean;
  callouts: { callout: string; xPercent: number; yPercent: number }[];
  parts: SoloPart[]; usage: SoloUsage; fetchedAt: string;
}
export interface SoloSelection {
  source: "solocatalog"; vin: string; code: string; nameOriginal: string; nameRo: string;
  figure: string; callout: string; quantity: string; notes: string; notesRo: string;
  productionStart: string; productionEnd: string; conditionCode: string;
  conditions: SoloCondition[]; fitment: SoloPart["fitment"]; release: string; capturedAt: string;
}
