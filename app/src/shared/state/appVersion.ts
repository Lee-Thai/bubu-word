import { useEffect, useState } from "react";
import { appVersion } from "../../ipc/system";

export function useAppVersion(): string {
  const [version, setVersion] = useState("");
  useEffect(() => {
    appVersion().then(setVersion, () => {});
  }, []);
  return version;
}
