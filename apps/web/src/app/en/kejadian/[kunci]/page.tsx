import { en } from "@/bahasa/en";
import { HalamanKejadian, kunciStatis, metadataKejadian } from "@/halaman/kejadian";

type Props = Parameters<typeof HalamanKejadian>[0];

export const generateStaticParams = kunciStatis;
export const generateMetadata = (p: Props) => metadataKejadian(p, en);

export default HalamanKejadian;
