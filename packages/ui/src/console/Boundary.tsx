// A page that fails to draw (card GV24's review): the shell stands, the fault
// is said in an alert, and the next page (the app keys the boundary by it) or
// Refresh (`reset`) draws afresh. React takes an error boundary as a class only.
import { Component, type ReactNode } from "react";

export class Boundary extends Component<
  { children: ReactNode; reset: number },
  { fault: string | null }
> {
  override state: { fault: string | null } = { fault: null };

  static getDerivedStateFromError(e: unknown): { fault: string } {
    return { fault: e instanceof Error ? e.message : String(e) };
  }

  override componentDidUpdate(before: { reset: number }): void {
    if (before.reset !== this.props.reset && this.state.fault !== null)
      this.setState({ fault: null });
  }

  override render(): ReactNode {
    if (this.state.fault === null) return this.props.children;
    return (
      <div className="panel-state panel-state-error" role="alert" data-testid="page-fault">
        <p className="panel-state-title">This page could not be drawn</p>
        <p className="panel-state-message">{this.state.fault}</p>
        <p className="panel-state-next">
          Next: press Refresh, or open another page. If it happens again, the server may be of
          another version than this page: reload it.
        </p>
      </div>
    );
  }
}
