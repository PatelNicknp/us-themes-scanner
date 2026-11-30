export function Sparkline({
  close,
  ema9,
  ema21,
  avwap,
}: {
  close: number[];
  ema9: (number | null)[];
  ema21: (number | null)[];
  avwap: (number | null)[];
}) {
  if (close.length < 2) return null;
  const nums = [...close, ...ema9, ...ema21, ...avwap].filter(
    (value): value is number => typeof value === "number" && Number.isFinite(value),
  );
  if (!nums.length) return null;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min || 1;
  const width = 220;
  const height = 74;
  const pad = 4;
  const x = (index: number, length: number) => pad + (index / Math.max(1, length - 1)) * (width - pad * 2);
  const y = (value: number) => pad + (1 - (value - min) / span) * (height - pad * 2);

  function line(series: (number | null)[]) {
    let path = "";
    let drawing = false;
    series.forEach((value, index) => {
      if (value == null || !Number.isFinite(value)) {
        drawing = false;
        return;
      }
      path += `${drawing ? "L" : "M"}${x(index, series.length).toFixed(1)},${y(value).toFixed(1)}`;
      drawing = true;
    });
    return path;
  }

  const price = line(close);
  const area = `${price} L${x(close.length - 1, close.length).toFixed(1)},${height - pad} L${x(0, close.length).toFixed(1)},${height - pad} Z`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="spark" role="img" aria-label="Price chart with short averages">
      <path d={area} className="spark-area" />
      <path d={line(ema21)} className="spark-ema21" />
      <path d={line(ema9)} className="spark-ema9" />
      <path d={line(avwap)} className="spark-avwap" />
      <path d={price} className="spark-price" />
    </svg>
  );
}
