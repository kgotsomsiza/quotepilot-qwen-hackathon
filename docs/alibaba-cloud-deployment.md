# Alibaba Cloud Deployment Plan

QuotePilot is ready to run as a Node.js web backend on Alibaba Cloud. The simplest judging deployment is an Alibaba Cloud ECS instance or container runtime in the Singapore region, using the public repository plus environment variables.

Relevant Alibaba Cloud docs:

- ECS Node.js environment setup: https://www.alibabacloud.com/help/en/ecs/user-guide/manually-deploy-a-node-js-environment
- Serverless App Engine can deploy source code, code packages, or Docker images: https://www.alibabacloud.com/help/en/sae/product-overview/what-is-serverless-app-engine
- Elastic Container Instance can run Docker containers without managing servers: https://www.alibabacloud.com/help/en/eci/product-overview/what-is-elastic-container-instance

## Recommended Path

1. Create an Alibaba Cloud ECS instance or container runtime in Singapore.
2. Install Node.js 20+ and Git, or deploy the included `Dockerfile`.
3. Clone the public QuotePilot repository.
4. Create a private `.env` on the server from `.env.example`.
5. Set the required Qwen values:
   - `DASHSCOPE_API_KEY`
   - `QWEN_BASE_URL=https://dashscope-intl.aliyuncs.com/compatible-mode/v1`
   - `QWEN_MODEL=qwen3.7-plus`
   - `PORT=3000`
6. Optionally add email connector credentials if the live judging build should sync and send real email.
7. Start with `npm ci --omit=dev && npm start`, or build/run the container:

```bash
docker build -t quotepilot .
docker run --env-file .env -p 3000:3000 quotepilot
```

8. Put a domain, load balancer, or reverse proxy in front of port `3000`, then provide that public URL in Devpost as the working demo/test build.

## Proof Links For Devpost

Use these public repository links as deployment proof:

- `Dockerfile` shows the deployable backend container.
- `server.mjs` shows the running Node backend and Qwen Cloud Model Studio API integration.
- `README.md` and this file show setup and deployment instructions.

## Notes

- Keep `.env`, API key CSV files, local `data/`, logs, and demo recordings off the server repo and out of Git.
- For judging, Manual mode is safest by default. Guarded and Always modes should be demonstrated with controlled test messages and connector credentials.
- If the instance restarts, local JSON state may reset unless `data/` is mounted to persistent storage. For the hackathon demo, this is acceptable as long as sample setup and test data are available.
