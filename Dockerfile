# syntax=docker/dockerfile:1
FROM oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d
WORKDIR /app
COPY server.js ./
COPY public/ ./public/
ADD --checksum=sha256:6d0571c49fc1c4ba115f586454630e3e6922fa1f15f6674f4841840057b76c2a https://michidk.github.io/divecomputer-rs/tools/pkg/divecomputer_wasm.js ./public/pkg/divecomputer_wasm.js
ADD --checksum=sha256:be08c571e4bbdf48bbec2358790f4e3fd82e3633e45f8af27a88455bfcba46e2 https://michidk.github.io/divecomputer-rs/tools/pkg/divecomputer_wasm_bg.wasm ./public/pkg/divecomputer_wasm_bg.wasm
RUN chmod 644 public/pkg/*
ENV HOST=0.0.0.0
USER bun
EXPOSE 3000
CMD ["bun", "server.js"]
