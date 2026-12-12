import archive from "../../../docs/content/initial/archive.json";
import creators from "../../../docs/content/initial/creators.json";
import fandoms from "../../../docs/content/initial/fandoms.json";
import packs from "../../../docs/content/initial/packs.json";
import resources from "../../../docs/content/initial/resources.json";
import taxonomy from "../../../docs/content/initial/taxonomy.json";
import { validateContentPreparation } from "./content-preparation";

export function readInitialContent() {
  return validateContentPreparation({ taxonomy, resources, fandoms, creators, archive, packs });
}
