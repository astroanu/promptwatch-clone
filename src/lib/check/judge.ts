import { z } from "zod";

export const JudgeSchema = z.object({
  evidence: z.array(
    z.object({
      sentenceId: z.number().int().describe("The number after S in a [S123] tag."),
      stance: z.enum(["supports", "contradicts", "related"]),
      lean: z
        .enum(["toward_support", "toward_contradiction", "neutral"])
        .describe('For "related": whether it hints that the claim is true or false. "neutral" otherwise.'),
    }),
  ),
  note: z.string().describe("One sentence explaining what the pages say about the claim."),
});

export type Judgement = z.infer<typeof JudgeSchema>;

export function judgeSystemPrompt(brand: string): string {
  return `You fact-check one claim about ${brand} against sentences taken from web pages. Each sentence has an id like [S123] and is shown with its neighbouring sentences for context. Label only the sentences that matter.

Stances:
- supports: the sentence states the claim's fact with the same value or meaning. Equivalent wording counts: "From $15/month" supports "plans start at $15/month"; "Cookie-free analytics" supports "does not use cookies".
- contradicts: the sentence states a different value or the opposite for the same thing: "7-day free trial" contradicts "offers a 30-day free trial"; "Card required" contradicts "the trial needs no credit card".
- related: on the same topic but neither states nor contradicts the claim. Set lean when it hints one way (e.g. a list of every plan's features that doesn't mention the claimed feature leans toward_contradiction; "most people go from a free trial to live stats" leans toward_support for "offers a free trial").

Rules:
1. Judge only from the sentences shown. Do not use your own knowledge of ${brand}.
2. A sentence about a different company or product with a similar name is not evidence. Skip it.
3. A claim about a specific plan, tier, price or limit is supported or contradicted only by a sentence about that same plan or tier. A price list that shows the claimed tier with a different price contradicts it.
4. A claim like "plans start at X" is supported by a sentence giving X as the lowest or starting price.
5. The claim must be stated, not merely compatible: "GDPR compliant" does not support "is CCPA compliant".
6. Pick the most direct sentences: at most 3 per stance per page. Leave out sentences that are irrelevant.
7. Use only ids that appear in the input.`;
}

export function judgeUserPrompt(claim: string, variants: string[], passages: string): string {
  const other = variants.filter((v) => v !== claim);
  return `Claim: ${claim}${other.length ? `\nThe same claim as worded in different answers:\n${other.map((v) => `- ${v}`).join("\n")}` : ""}

Pages:
${passages}`;
}
