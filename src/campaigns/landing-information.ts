import { z } from "zod";

const paragraph = z.string().trim().min(1).max(1200);
export const landingInformationSchema = z.strictObject({
  terms: z.array(paragraph).max(20),
  faq: z.array(z.strictObject({
    question: z.string().trim().min(1).max(240),
    answer: paragraph,
  })).max(30),
});
export type LandingInformation = z.infer<typeof landingInformationSchema>;
