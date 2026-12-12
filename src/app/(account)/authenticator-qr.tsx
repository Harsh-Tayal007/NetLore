import { qrGeometry } from "../../shared/qr";

export function AuthenticatorQr({ uri }: { uri: string }) {
  const { size,path } = qrGeometry(uri);

  return (
    <svg className="block h-auto w-56 max-w-full" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges"
      role="img" aria-label="Authenticator setup QR code">
      <rect width={size} height={size} fill="white" />
      <path d={path} fill="black" />
    </svg>
  );
}
