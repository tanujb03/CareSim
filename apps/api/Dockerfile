# The API as Render runs it (design, section 22). Built from the top folder of the repository:
#   docker build --file apps/api/Dockerfile --tag caresim-api .
# Settings come from outside, by the names in .env.example. None is in the image.

# Node.js 22.24.0. The digest makes every build start from the very same files.
FROM node:22-trixie-slim@sha256:45721e27b64d8e502e2f73c1662ecc4ec1e21da6c750402cbff7b508b4e42298 AS build
WORKDIR /repo
# The version of pnpm is the one that package.json names.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
RUN corepack enable pnpm && corepack install
COPY apps/api apps/api
COPY packages packages
RUN pnpm --filter "@caresim/api..." install --frozen-lockfile
RUN pnpm --filter "@caresim/api..." run build
# Only what runs: the API, our packages it uses, and their packages without the tools for development.
RUN pnpm --filter @caresim/api deploy --prod --legacy /out && rm -rf /out/src

FROM node:22-trixie-slim@sha256:45721e27b64d8e502e2f73c1662ecc4ec1e21da6c750402cbff7b508b4e42298
ENV NODE_ENV=production
# The same places as in the repository, because the API looks for the folder "content" from its own files.
WORKDIR /repo/apps/api
COPY --from=build /out .
# What it reads there: the demo centre, its scenarios and the course.
COPY content/demo /repo/content/demo
COPY content/frameworks /repo/content/frameworks
COPY content/scenarios /repo/content/scenarios
# Comes with the image of Node.js, and is not root. The files above belong to root, so the API cannot change itself.
USER node
CMD ["node", "dist/main.js"]
