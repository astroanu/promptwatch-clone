// Creates the Fathom demo project with buyer-style prompts. Run: npm run seed
import { getDb } from "@/db";
import { projects, prompts } from "@/db/schema";

const db = getDb();

const project = db
  .insert(projects)
  .values({
    brand: "Fathom",
    website: "https://usefathom.com",
    aliases: ["Fathom Analytics", "usefathom"],
    competitors: ["Plausible", "Google Analytics", "Simple Analytics", "Matomo", "Umami"],
  })
  .returning()
  .get();

const buyerPrompts = [
  // Unbranded: does the brand show up at all?
  "What are the best privacy-friendly alternatives to Google Analytics?",
  "Which cookieless website analytics tools are GDPR compliant?",
  "What is a simple website analytics tool for a small business that doesn't need a cookie banner?",
  // Branded: what do models claim about the brand?
  "How much does Fathom Analytics cost?",
  "Does Fathom Analytics have a free plan or free trial?",
  "Fathom Analytics vs Plausible: which should I choose?",
  "Where does Fathom Analytics store data and is it GDPR compliant?",
  "What features does Fathom Analytics include?",
];

db.insert(prompts)
  .values(buyerPrompts.map((text) => ({ projectId: project.id, text })))
  .run();

console.log(`Created project #${project.id} (${project.brand}) with ${buyerPrompts.length} prompts.`);
