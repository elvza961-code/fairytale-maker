// Standalone fake Gemini for manual runs: `npm run fake-gemini`, then start the server with
// GEMINI_API_KEY=fake GEMINI_BASE_URL=<printed url>. Default scenario: "auto", a gentle story sized to the requested length.
import { FakeGemini } from "../src/fake-gemini/server";

const fake = new FakeGemini().setDefault({ kind: "auto" });
const url = await fake.start();
process.on("SIGINT", () => fake.stop().then(() => process.exit(0)));
console.log(`Fake Gemini listening on ${url}`);
