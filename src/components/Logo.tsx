export function Logo({ variant = "wordmark" }: { variant?: "wordmark" | "symbol" }) {
  return variant === "symbol" ? (
    <span className="brand-image brand-symbol" aria-hidden="true">
      <img src="/neuranote-symbol.webp" alt="" width={1024} height={1024} />
    </span>
  ) : (
    <span className="brand-image brand-wordmark">
      <img src="/neuranote-wordmark.png" alt="NeuraNote" width={1344} height={756} />
    </span>
  );
}
