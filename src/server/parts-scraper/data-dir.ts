function getPartsScraperDataDir(): string {
  return process.env.PARTS_SCRAPER_DATA_DIR || process.cwd();
}

export { getPartsScraperDataDir };
