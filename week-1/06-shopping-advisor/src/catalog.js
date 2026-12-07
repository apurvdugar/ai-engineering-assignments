import { CURRENCY } from "./data.js";

const normalize = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const CATEGORY_ALIASES = {
  laptop: "laptop", laptops: "laptop", notebook: "laptop", notebooks: "laptop",
  accessories: "accessories", accessory: "accessories",
};

/** "16GB" -> 16, "8 gb" -> 8, missing/invalid -> null. */
export function parseRamGB(ram) {
  const match = /^\s*(\d+(?:\.\d+)?)\s*gb\s*$/i.exec(String(ram ?? ""));
  return match ? Number(match[1]) : null;
}

/** Public view of a product with derived availability fields. */
function view(p) {
  return {
    name: p.name,
    category: p.category,
    price: p.price,
    currency: CURRENCY,
    ...(p.ram ? { ram: p.ram } : {}),
    stock: p.stock,
    inStock: p.stock > 0,
  };
}

/** Deterministic catalogue logic. All filtering and price maths happen here, not in the model. */
export function createCatalog(products) {
  const items = products.map((p) => ({ ...p }));
  const productNames = () => items.map((p) => p.name);

  /** Exact name match first, then a unique partial match ("macbook", "vivobook", "dell"). */
  function findProduct(productName) {
    const query = normalize(productName);
    if (!query) return { status: "not_found" };
    const exact = items.find((p) => normalize(p.name) === query);
    if (exact) return { status: "found", product: exact };
    const tokens = query.split(" ");
    const partial = items.filter((p) => {
      const name = normalize(p.name);
      return name.includes(query) || tokens.every((t) => name.includes(t));
    });
    if (partial.length === 1) return { status: "found", product: partial[0] };
    if (partial.length > 1) return { status: "ambiguous", candidates: partial };
    return { status: "not_found" };
  }

  function searchProduct(productName) {
    const r = findProduct(productName);
    if (r.status === "found") return { found: true, product: view(r.product) };
    if (r.status === "ambiguous") {
      return { found: false, ambiguous: true, message: "Several store products match; ask the user which one.", candidates: r.candidates.map(view) };
    }
    return { found: false, message: `"${productName}" is not in the store catalogue.`, storeProducts: productNames() };
  }

  function checkStock(productName) {
    const r = findProduct(productName);
    if (r.status === "found") {
      const p = r.product;
      return { found: true, name: p.name, stock: p.stock, inStock: p.stock > 0, availability: p.stock > 0 ? `In stock (${p.stock} units)` : "Out of stock" };
    }
    if (r.status === "ambiguous") return { found: false, ambiguous: true, candidates: r.candidates.map((p) => p.name) };
    return { found: false, message: `"${productName}" is not in the store catalogue.`, storeProducts: productNames() };
  }

  /** category required; maxPrice inclusive; minRamGB excludes products with no RAM spec. */
  function filterProducts({ category, maxPrice, minRamGB }) {
    const key = CATEGORY_ALIASES[normalize(category)] ?? normalize(category);
    const known = [...new Set(items.map((p) => p.category))];
    if (!known.includes(key)) {
      return { category: key, matchCount: 0, products: [], message: "Unknown category.", storeCategories: known };
    }
    const matches = items
      .filter((p) => p.category === key)
      .filter((p) => maxPrice === undefined || p.price <= maxPrice)
      .filter((p) => {
        if (minRamGB === undefined) return true;
        const ram = parseRamGB(p.ram);
        return ram !== null && ram >= minRamGB;
      })
      .sort((a, b) => a.price - b.price)
      .map(view);
    return {
      category: key,
      filters: { maxPrice: maxPrice ?? null, minRamGB: minRamGB ?? null },
      matchCount: matches.length,
      inStockCount: matches.filter((p) => p.inStock).length,
      products: matches,
    };
  }

  /** Bonus: combined price of selected products and budget check. */
  function calculateBundle(selections, budget) {
    const lines = [];
    const problems = [];
    for (const { productName, quantity } of selections) {
      const r = findProduct(productName);
      if (r.status !== "found") {
        problems.push(`${productName}: ${r.status === "ambiguous" ? "ambiguous name" : "not in catalogue"}`);
        continue;
      }
      const p = r.product;
      if (quantity > p.stock) problems.push(`${p.name}: requested ${quantity}, only ${p.stock} in stock`);
      lines.push({ name: p.name, unitPrice: p.price, quantity, lineTotal: p.price * quantity, inStock: p.stock > 0, stock: p.stock });
    }
    const total = lines.reduce((s, l) => s + l.lineTotal, 0);
    const result = { currency: CURRENCY, lines, total, allAvailable: problems.length === 0, problems };
    if (budget !== undefined) {
      result.budget = budget;
      result.withinBudget = total <= budget;
      result.difference = budget - total; // positive = money left, negative = over budget
    }
    return result;
  }

  return { searchProduct, checkStock, filterProducts, calculateBundle };
}
