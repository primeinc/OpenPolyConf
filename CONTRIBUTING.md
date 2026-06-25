# Contributing to OpenPolyConf

Thanks for your interest. Contributions are welcome.

## Before You Start

- For bugs, open an issue first describing what you found and how to reproduce it.
- For new features, open an issue to discuss the idea before writing code — some things are intentionally out of scope.
- Small fixes (typos, docs, obvious bugs) can go straight to a PR.

## Development Setup

```bash
git clone https://github.com/yourusername/openpolyconf.git
cd openpolyconf
make setup
docker compose up          # starts all services with hot-reload
```

The backend reloads on Python file changes. The frontend uses Vite HMR.
Template files (`.cfg.j2`) take effect immediately without restarting anything.

## Pull Requests

1. Fork the repo and create a branch from `main`.
2. Keep PRs focused — one thing per PR.
3. Backend: add or update tests for any logic change (`make test`).
4. Follow existing code style — no linting configuration is enforced, just be consistent.
5. Update docs if your change affects user-visible behaviour.

## License

By submitting a pull request you agree that your contribution will be licensed
under the [GPL-3.0 License](LICENSE) that covers this project.

For commercial licensing questions, contact mataruso@gmail.com.
