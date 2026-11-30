FROM node:24-bookworm-slim
LABEL org.opencontainers.image.source="https://github.com/Arcix3122/localcommander-mcp"
LABEL io.modelcontextprotocol.server.name="io.github.Arcix3122/localcommander"
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
    && npm cache clean --force \
    && mkdir -p /home/node/.mcp-auth \
    && chown -R node:node /home/node/.mcp-auth
COPY --chown=node:node bin/ ./bin/
COPY --chown=node:node lib/ ./lib/
COPY LICENSE ./LICENSE
USER node
ENV MCP_REMOTE_CONFIG_DIR=/home/node/.mcp-auth
EXPOSE 9696
ENTRYPOINT ["node", "bin/localcommander.js"]
CMD ["serve", "--callback-port", "9696", "--host", "localhost", "--bind-host", "0.0.0.0"]
