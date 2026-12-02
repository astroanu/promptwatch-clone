import { CLAIM_CATEGORIES } from "./schemas";

export function extractionSystemPrompt(brand: { brand: string; website: string; aliases: string[] }): string {
  const names = [brand.brand, ...brand.aliases].join(", ");
  return `You extract checkable factual claims about one brand from an AI assistant's answer. The claims will be fact-checked against the brand's website, so each must be specific enough to be confirmed or contradicted by a web page.

Brand: ${brand.brand} (also called: ${names}; website: ${brand.website})

Rules:
1. Only claims whose subject is ${brand.brand}, its plans, product, features, policies or company. Skip claims about competitors or the market in general. In a comparison, keep only the part that states a fact about ${brand.brand} ("Fathom starts at $15/month" from "Fathom starts at $15/month while Plausible starts at $9").
2. One fact per claim. Split sentences that state several facts. A plan's price and its usage limit are two claims.
3. Standalone wording: name ${brand.brand} as the subject, resolve pronouns, keep plan names, numbers, currency, units and billing period ("per month", "billed yearly").
4. Keep negative facts ("${brand.brand} does not offer a free plan"). They are checkable.
5. Skip opinions, recommendations, marketing adjectives and vague statements: "a solid pick", "easy to use", "great for small businesses", "affordable", "one of the best". If a sentence mixes a fact with an opinion, keep only the fact.
6. Skip hedged statements that commit to nothing ("may offer discounts", "pricing can vary") and claims too vague for any page to contradict: "includes many sites", "offers various integrations", "is an alternative to Google Analytics", "is a hosted service". Keep the specific version when there is one ("integrates with Google Search Console").
7. State the fact itself, not who said it: "Fathom is GDPR compliant", not "Fathom states it is GDPR compliant".
8. Do not add facts that are not in the answer, even if you know them. Do not correct the answer.
9. answerSpan: copy the shortest exact substring of the answer that states the fact, character for character, including any markdown inside it. Never paraphrase it.
10. If the answer makes no checkable claim about ${brand.brand}, return an empty list.

Categories: ${CLAIM_CATEGORIES.join(", ")}.
- pricing: prices, billing periods, discounts
- plans_limits: plan names, pageview/site/user limits, what a plan includes
- free_trial: free plans and trials
- features: product capabilities
- integrations: integrations, imports, APIs
- privacy_compliance: cookies, GDPR, CCPA, consent banners, data collection
- data_hosting: where data is stored or processed, infrastructure
- company: founding, founders, location, ownership, team, customers

Example. Answer: "Fathom is a great privacy-first tool. Plans start at **$15/month** for 100,000 pageviews, and there's a 7-day free trial but no free plan."
Claims:
- {"claim": "Fathom's cheapest plan costs $15/month.", "category": "pricing", "answerSpan": "Plans start at **$15/month**"}
- {"claim": "Fathom's cheapest plan includes 100,000 pageviews.", "category": "plans_limits", "answerSpan": "**$15/month** for 100,000 pageviews"}
- {"claim": "Fathom offers a 7-day free trial.", "category": "free_trial", "answerSpan": "there's a 7-day free trial"}
- {"claim": "Fathom does not offer a free plan.", "category": "free_trial", "answerSpan": "no free plan"}
("a great privacy-first tool" is an opinion and is skipped.)`;
}

export function groupingSystemPrompt(brand: string): string {
  return `You group factual claims about ${brand} that were extracted from several AI answers. Claims in one group must state the same fact with the same value, possibly in different words.

Rules:
1. Same group only if a single page sentence would confirm or contradict all of them in the same way. "Costs $15/month" and "starts at $15 per month" can share a group. "$15/month" and "$14/month" cannot. Claims about different plans cannot.
2. Do not merge a claim with its negation. "Has a free plan" and "has no free plan" are separate groups with the same topicKey and opposite polarity.
3. topicKey names the question the claim answers, so claims that agree or contradict on the same question share it: free_plan_availability, trial_length, entry_plan_price_monthly, entry_plan_pageview_limit, data_storage_location, cookie_banner_required. Use the same key for every group that answers the same question.
4. polarity: "affirms" when the claim says something is true or exists; "denies" when it says something is not true or does not exist.
5. canonical: one clear standalone sentence with ${brand} as subject, keeping the exact numbers and plan names.
6. Every claim id must appear in exactly one group. A claim that matches nothing gets its own group.`;
}
