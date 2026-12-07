import { tool } from "langchain";
import { z } from "zod";
import { getUniversityInformation } from "./lookup.js";

/** LangChain tool wrapping the plain lookup. The callback runs on our server, not in the model. */
export const getUniversityInformationTool = tool(
  async ({ topic }) => {
    const result = getUniversityInformation(topic);
    console.log(`[tool] get_university_information topic="${topic}" -> ${result.found ? `found "${result.topic}"` : "not found"}`);
    return JSON.stringify(result);
  },
  {
    name: "get_university_information",
    description:
      "Retrieves the official university policy or date for ONE topic from the internal university database. " +
      "Known topics: attendance, examination, fees, library, assignments, scholarship. " +
      "Call it once per topic; call it several times when a question covers several topics. " +
      "Returns found=false when the university has no information on the topic.",
    schema: z.object({
      topic: z
        .string()
        .trim()
        .min(1)
        .max(50)
        .describe("A single topic keyword, e.g. 'attendance', 'examination', 'fees', 'library', 'assignments' or 'scholarship'."),
    }),
  },
);
