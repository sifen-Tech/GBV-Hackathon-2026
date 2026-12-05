declare module "multer" {
  import type { Request, RequestHandler } from "express";

  export interface MulterFile {
    fieldname: string;
    originalname: string;
    encoding: string;
    mimetype: string;
    size: number;
    buffer: Buffer;
    path?: string;
    destination?: string;
    filename?: string;
  }

  interface FileFilterCallback {
    (error: null, acceptFile: boolean): void;
    (error: Error): void;
  }

  interface Options {
    storage?: unknown;
    limits?: {
      fieldNameSize?: number;
      fieldSize?: number;
      fields?: number;
      fileSize?: number;
      files?: number;
      parts?: number;
      headerPairs?: number;
    };
    fileFilter?: (
      req: Request,
      file: MulterFile,
      callback: FileFilterCallback,
    ) => void;
  }

  interface MulterInstance {
    single(fieldName: string): RequestHandler;
    array(fieldName: string, maxCount?: number): RequestHandler;
    none(): RequestHandler;
  }

  function multer(options?: Options): MulterInstance;

  namespace multer {
    function memoryStorage(): unknown;
    function diskStorage(options: {
      destination:
        | string
        | ((
            req: Request,
            file: MulterFile,
            cb: (error: Error | null, destination: string) => void,
          ) => void);
      filename: (
        req: Request,
        file: MulterFile,
        cb: (error: Error | null, filename: string) => void,
      ) => void;
    }): unknown;
    class MulterError extends Error {
      code: string;
      field?: string;
    }
  }

  export = multer;
}
