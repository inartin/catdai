import Image from "next/image";

// Size the visible marks evenly, allowing for transparent padding in the source images.
const paymentLogos = [
  {
    src: "/brands/mastercard.svg",
    alt: "Mastercard",
    width: 152,
    height: 108,
    className: "w-[42px]",
  },
  {
    src: "/brands/visa_blue.svg",
    alt: "Visa",
    width: 3385,
    height: 2078,
    className: "w-[78px]",
  },
  {
    src: "/brands/maib.png",
    alt: "maib",
    width: 156,
    height: 44,
    className: "w-[52px]",
    provider: "maib",
    footerOnly: true,
  },
  {
    src: "/brands/mia_clean.svg",
    alt: "MIA",
    width: 245,
    height: 59,
    className: "w-[52px]",
    provider: "maib",
  },
  {
    src: "/brands/paddle.svg",
    alt: "Paddle",
    width: 175,
    height: 51,
    className: "w-12",
    provider: "paddle",
  },
];

export default function PaymentLogos({ provider, checkout = false, className = "" }) {
  const logos = paymentLogos.filter(logo => (!logo.provider || logo.provider === provider)
    && (!checkout || !logo.footerOnly));

  return (
    <div className={`flex flex-wrap justify-center ${checkout ? "gap-1" : "gap-2"} ${className}`}
      role="group" aria-label="Payment systems">
      {logos.map(logo => (
        <span key={logo.alt}
          className={`flex items-center justify-center overflow-hidden rounded-md border border-divider bg-(--theme-brand-mark-background) ${checkout ? "h-7 w-11" : "h-9 w-15"}`}>
          <Image src={logo.src} alt={logo.alt} width={logo.width} height={logo.height}
            className={`${logo.className} h-auto max-w-none shrink-0 ${checkout ? "scale-75" : ""}`}
            loading="lazy" unoptimized />
        </span>
      ))}
    </div>
  );
}
