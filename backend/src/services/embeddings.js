const OpenAI = require("openai");

const EMBEDDING_DIMENSION = 1536;

function createFallbackEmbedding(text) {
  const vector = new Float32Array(EMBEDDING_DIMENSION);
  let seed = 2166136261;

  for (let index = 0; index < text.length; index += 1) {
    seed ^= text.charCodeAt(index);
    seed = Math.imul(seed, 16777619);
  }

  for (let index = 0; index < EMBEDDING_DIMENSION; index += 1) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    vector[index] = ((seed % 2000) / 1000) - 1;
  }

  return Array.from(vector);
}

async function generateEmbedding(text) {
  const cleanText = String(text || "").trim();
  if (!cleanText) {
    return createFallbackEmbedding("empty incident report");
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return createFallbackEmbedding(cleanText);
  }

  const client = new OpenAI({ apiKey });

  try {
    const response = await client.embeddings.create({
      model: "text-embedding-3-small",
      input: cleanText
    });
    return response.data[0].embedding;
  } catch (error) {
    return createFallbackEmbedding(cleanText);
  }
}

module.exports = {
  EMBEDDING_DIMENSION,
  generateEmbedding
};
