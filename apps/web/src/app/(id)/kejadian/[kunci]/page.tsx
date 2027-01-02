import { id } from "@/bahasa/id";
import { HalamanKejadian, kunciStatis, metadataKejadian } from "@/halaman/kejadian";

type Props = Parameters<typeof HalamanKejadian>[0];

export const generateStaticParams = kunciStatis;
export const generateMetadata = (p: Props) => metadataKejadian(p, id);

export default HalamanKejadian;
