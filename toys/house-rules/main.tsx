import { mountToy } from "../../src/ToyPage";
import { App } from "./App";
import { meta } from "./meta";
import { codeInHash, decodeSystem } from "./share";
import "./house.css";

const code = codeInHash(location.hash);
const shared = code ? await decodeSystem(code) : null;

// Opening another share link in the same tab only changes the hash.
addEventListener("hashchange", () => {
  if (codeInHash(location.hash)) location.reload();
});

mountToy(meta, <App shared={shared} badLink={code !== null && shared === null} />);
