# Ubuntu-based container with tools
FROM ubuntu:25.04

ARG TARGETARCH

# Install Node.js, npm, and other dependencies
RUN apt-get update && apt-get install -y \
    curl \
    wget \
    git \
    tar \
    bash \
    ca-certificates \
    && curl -fsSL https://deb.nodesource.com/setup_18.x | bash - \
    && apt-get install -y nodejs \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# Install glab CLI
RUN GLAB_VERSION=$(wget -qO- "https://api.github.com/repos/profclems/glab/releases/latest" | grep '"tag_name":' | sed -E 's/.*"v([^"]+)".*/\1/') && \
    if [ "$TARGETARCH" = "arm64" ]; then ARCH="arm64"; else ARCH="x86_64"; fi && \
    wget -O /tmp/glab.tar.gz "https://github.com/profclems/glab/releases/latest/download/glab_${GLAB_VERSION}_Linux_${ARCH}.tar.gz" && \
    tar -xzf /tmp/glab.tar.gz -C /tmp && \
    mv /tmp/bin/glab /usr/local/bin/glab && \
    chmod +x /usr/local/bin/glab && \
    rm -rf /tmp/glab.tar.gz /tmp/bin && \
    glab version

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm install --production

# Install additional npm packages
RUN npm install -g claude-code opencode-ai fosscode

# Copy application code
COPY src ./src

# Create directory for cloned repos
RUN mkdir -p /tmp/gitlab-repos

# Create a non-root user
RUN useradd -m -u 1001 nodejs && \
    mkdir -p /home/nodejs/.config/glab-cli && \
    chown -R nodejs:nodejs /app /tmp/gitlab-repos /home/nodejs

# Switch to non-root user
USER nodejs

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD node -e "console.log('healthy')" || exit 1

# Start the application
CMD ["node", "src/index.js"]
