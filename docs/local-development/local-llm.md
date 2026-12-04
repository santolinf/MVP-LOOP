# Testing CV field extraction with a local model

`LLM_PROVIDER=local_llm` sends the CV text to a small model on your own machine (or devdesktop) instead of Vertex AI, so
you can exercise the real extraction path without a cloud call. It is for development and test only: config refuses it
in production. Results show the pipeline works, not how accurate Gemini will be; small models miss fields and sometimes
break JSON (the run then ends `COULD_NOT_READ` / `NO_FIELDS`, which is the normal fallback).

## 1. Run a model server

Any OpenAI-compatible server works (Ollama, llama.cpp, LM Studio, vLLM). With Ollama:

```powershell
ollama pull qwen2.5:7b-instruct
ollama serve
```

Use a 3-4B model (for example `qwen2.5:3b-instruct`) on a laptop without a GPU. To reach it from another machine
(devdesktop), start Ollama with `OLLAMA_HOST=0.0.0.0` and only on a trusted network: it has no authentication.

## 2. Point the app at it

In `.env`:

```bash
LLM_PROVIDER=local_llm
LOCAL_LLM_URL=http://devdesktop:11434   # or http://localhost:11434
LOCAL_LLM_MODEL=qwen2.5:7b-instruct
# LOCAL_LLM_TIMEOUT_MS=120000           # raise for slow CPU inference
```

Restart `pnpm dev`, upload a synthetic CV from `apps/api/test/fixtures/cv/`, and check the AI profile review page.
The app log shows `local llm extraction finished` with a duration and never CV text.

## Notes

- The same prompt, `LlmOutputSchema` check and verbatim-excerpt rule (A4) apply as for Gemini, so a field the model
  invents without a matching excerpt is dropped.
- CV text goes only to the URL you configure. Do not point it at a shared or internet-facing server with real CVs.
- Not available on the DEV VM compose file: the VM cannot reach your devdesktop.
