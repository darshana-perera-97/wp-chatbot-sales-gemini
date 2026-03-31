import { render, screen } from "@testing-library/react";
import App from "./App";

beforeEach(() => {
  sessionStorage.removeItem("wp-chatbot-auth");
});

test("redirects to login when not authenticated", () => {
  render(<App />);
  expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument();
});
