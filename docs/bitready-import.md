# Add a question with your own AI

1. In **Practice → Add question** on the web (or **Practice → Import JSON** on desktop), choose **Generate an authoring prompt**. Select the type, difficulty, duration and, for code, C11 or C++17. Describe the API and the behavior you want. Generate and copy the prompt into your preferred assistant. BitReady builds instructions from the shared contract and schema; it does not send the idea to an AI.
2. Paste one complete JSON object, with no code fences, or load a file. For ready-to-edit examples, use **C function** or **Theory**. Give each new question a unique lowercase ID and version 1. Raise the version only to intentionally revise an existing ID.
3. **Validate package** checks the fields and, for executable packages, runs the author's reference against every public test. Check the wording and starter files in the preview. No package is added to the library until you choose **Confirm and publish**. Select **Open question** to practice.

For a coding question, give the AI a concrete API such as:
> Write a C11 fixture exercise for uint8_t limit_sample(uint8_t value) in sensor.c with sensor.h. Keep 0…200 unchanged and return 200 above it. Provide an editable, compilable placeholder body, a separate author-only reference, and eight distinct public fixtures with independently derived outputs. Include the contract for every byte, including 199, 200, 201 and 255.

For theory, try:
> Ask how to handle 115200-baud UART receive backpressure with an empty 128-byte queue and a 20 ms consumer stall, 8N1. Require explicit assumptions and a recovery plan. Use independent language, empty source maps, no executable tests and a concrete rubric.

The [C example](../frontend/src/importExamples/coding.json) and [theory example](../frontend/src/importExamples/theory.json) are author packages, not learner handouts. Never put a solution in a starter, fixture, prompt or hint. Only use content you can share. The [contract](../backend/forgepad/authoring_contract.txt) and [JSON Schema](../backend/forgepad/question.schema.json) are used by both hosts.

To create the full standalone prompt outside the UI with backend dependencies installed, run from the repository root:

```sh
PYTHONPATH=backend python3 -c 'from forgepad.generator import authoring_prompt; print(authoring_prompt("Design a bounded UART buffer with a documented API"))' > bitready-prompt.txt
```

Question packages are private authoring data. Practice and draft views omit reference files and solution notes, but the explicit author export contains them. Review all generated content before publishing. Passing sample cases alone is not proof of a correct solution.
