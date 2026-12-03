import { isAbsolute, relative, sep } from "node:path";

import type { CardSourceFiles } from "./card-catalog.ts";
import {
  IMPORT_CARDS_COPY,
  PARENT_PATH_SEGMENT,
  PNG_EXTENSION,
} from "./import-cards.constants.ts";

const { invalidProjectRoot, invalidSourcePath } = IMPORT_CARDS_COPY;

export async function createCardSourceFiles(
  projectRoot: string,
): Promise<CardSourceFiles> {
  const root = await Deno.realPath(projectRoot).catch(() => {
    throw new Error(invalidProjectRoot);
  });

  async function resolveSourcePath(path: string): Promise<string> {
    const sourcePath = await Deno.realPath(path);
    const relativePath = relative(root, sourcePath);
    const [firstSegment] = relativePath.split(sep);
    const isOutsideProject = !relativePath ||
      firstSegment === PARENT_PATH_SEGMENT || isAbsolute(relativePath);
    if (isOutsideProject) throw new Error(invalidSourcePath);
    return sourcePath;
  }

  return {
    readTextFile: async (path) =>
      Deno.readTextFile(await resolveSourcePath(path)),
    readFile: async (path) => Deno.readFile(await resolveSourcePath(path)),
    async listPngs(path) {
      const directory = await resolveSourcePath(path);
      const names: string[] = [];
      for await (const { isFile, name } of Deno.readDir(directory)) {
        const isPngFile = isFile && name.toLowerCase().endsWith(PNG_EXTENSION);
        if (isPngFile) names.push(name);
      }
      return names;
    },
  };
}
