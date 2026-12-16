import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Cpu } from "lucide-react";
import { Meter } from "./Surface";

it("distinguishes unsupported readings from measured zero", () => {
  const meter = (value?: number) =>
    renderToStaticMarkup(<Meter label="CPU" value={value} icon={Cpu} />);
  for (const value of [undefined, NaN, -1, 101]) {
    expect(meter(value)).toContain("Unavailable");
    expect(meter(value)).not.toContain("<progress");
  }
  expect(meter(0)).toContain('value="0"');
});
