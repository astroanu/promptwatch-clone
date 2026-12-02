import { z } from "zod";

export const CLAIM_CATEGORIES = [
  "pricing",
  "plans_limits",
  "free_trial",
  "features",
  "integrations",
  "privacy_compliance",
  "data_hosting",
  "company",
  "other",
] as const;

export type ClaimCategory = (typeof CLAIM_CATEGORIES)[number];

export const ExtractionSchema = z.object({
  claims: z.array(
    z.object({
      claim: z
        .string()
        .describe("One standalone, checkable fact about the brand, with the brand named as subject."),
      category: z.enum(CLAIM_CATEGORIES),
      answerSpan: z
        .string()
        .describe("The shortest exact substring of the answer that states this fact, copied character for character."),
    }),
  ),
});

export type Extraction = z.infer<typeof ExtractionSchema>;

export const GroupingSchema = z.object({
  groups: z.array(
    z.object({
      canonical: z.string().describe("Clear standalone wording of the shared claim."),
      category: z.enum(CLAIM_CATEGORIES),
      topicKey: z
        .string()
        .describe(
          "snake_case key for the question this claim answers, shared by claims that agree or contradict, e.g. free_plan_availability, price_100k_pageviews_monthly.",
        ),
      polarity: z.enum(["affirms", "denies"]).describe("affirms: states something is/exists. denies: states it is not/does not exist."),
      claimIds: z.array(z.number().int()),
    }),
  ),
});

export type Grouping = z.infer<typeof GroupingSchema>;
