# Build and CI

The `Contract CI` workflow runs on pushes and pull requests. It installs dependencies with npm, compiles the Solidity contract, and executes the Hardhat test suite.

A CI result is valid only when the workflow reaches a completed state with a successful conclusion. A configured workflow file alone is not evidence that tests have passed.

The website deployment workflow is manual. Enable GitHub Pages with GitHub Actions as the publishing source before running it.
