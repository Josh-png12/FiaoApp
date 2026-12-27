// El precio en cartulina fluorescente, sobre la repisa. Un poco torcida, distinta en cada puesto.
const GIROS = [-3, 2, -1, 3, -2, 2, 1, -3, 2];

export default function CartulinaPrecio({ texto, puesto = 0 }: { texto: string; puesto?: number }) {
  return (
    <span
      className="relative mt-[3px] inline-block bg-accion px-[11px] pt-px font-letrero font-normal whitespace-nowrap text-texto"
      style={{
        clipPath: "polygon(4% 0, 100% 7%, 96% 100%, 0 92%)",
        transform: `rotate(${GIROS[puesto % GIROS.length]}deg)`,
        fontSize: texto.length >= 10 ? 17 : texto.length >= 8 ? 20 : 24,
        lineHeight: "29px",
      }}
    >
      {texto}
    </span>
  );
}
