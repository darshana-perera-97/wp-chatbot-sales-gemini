const url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent";
const apiKey = "AIzaSyCZ7ps7WRhwEHnZWL7RjexmMZ71XWxpXCs"; // Replace with your actual key

const question =
  process.argv.slice(2).join(" ").trim() || "Longest river in sri lanka in sinhala";

const data = {
  contents: [
    {
      parts: [
        {
          text: question
        }
      ]
    }
  ]
};

async function generateContent() {
  try {
    const response = await fetch(`${url}?key=${apiKey}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(data)
    });

    const result = await response.json();

    if (!response.ok) {
      console.error("API error:", JSON.stringify(result, null, 2));
      process.exitCode = 1;
      return;
    }

    const text =
      result.candidates?.[0]?.content?.parts
        ?.map((p) => p.text)
        .filter(Boolean)
        .join("") ?? "(no text in response)";

    console.log(text);
  } catch (error) {
    console.error("Error calling Gemini API:", error);
  }
}

generateContent();