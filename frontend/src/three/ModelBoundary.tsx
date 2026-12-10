import { Component, type ReactNode } from 'react';

interface ModelBoundaryProps {
  /** Rendered if a GLB model fails to load (404, decode error…) instead of crashing the whole Canvas. */
  fallback: ReactNode;
  children: ReactNode;
}

/**
 * Error boundary for 3D models inside the R3F Canvas: without it, one failed useGLTF throws through
 * the scene and the twin renders black. Key it by model id so a new species gets a fresh attempt.
 */
export class ModelBoundary extends Component<ModelBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn('[3D] model failed to load, using procedural plants instead:', error);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
