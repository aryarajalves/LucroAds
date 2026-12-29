import React, { useRef, useState } from "react";
import { CheckCircle2, CloudUpload, Loader2 } from "lucide-react";

interface BackupImportSectionProps {
  uploading: boolean;
  onUploadFile: (file: File | null | undefined) => Promise<void>;
}

export const BackupImportSection: React.FC<BackupImportSectionProps> = ({
  uploading,
  onUploadFile,
}) => {
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFile = async (file: File | null | undefined) => {
    await onUploadFile(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] max-w-2xl space-y-5">
      <div>
        <h3 className="text-base font-bold text-slate-900">Importar Backup Externo</h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Envie arquivos de dump gerados fora do sistema ou migrados de outro ambiente.
        </p>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFile(e.dataTransfer.files?.[0]);
        }}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") fileInputRef.current?.click();
        }}
        className={`rounded-xl border-2 border-dashed p-10 text-center transition-colors cursor-pointer ${
          dragging
            ? "border-blue-500 bg-blue-50/60"
            : "border-slate-300 bg-slate-50/50 hover:border-blue-400 hover:bg-blue-50/20"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".dump,.gz,.sql"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        <div className="w-12 h-12 mx-auto rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mb-3">
          {uploading ? (
            <Loader2 className="w-6 h-6 animate-spin" />
          ) : (
            <CloudUpload className="w-6 h-6" />
          )}
        </div>
        <p className="text-sm font-semibold text-slate-800">
          {uploading ? "Enviando backup..." : "Arraste e solte o arquivo de backup aqui"}
        </p>
        <p className="text-xs text-slate-500 mt-1">ou clique para navegar no seu computador</p>
        <span className="inline-block mt-3 px-3 py-1 rounded-md bg-white border border-slate-200 text-xs text-slate-600">
          Formatos aceitos: .dump, .dump.gz, .sql (PostgreSQL)
        </span>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-600 space-y-1.5">
        <p className="font-semibold text-slate-800 flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 text-blue-600" />
          Observações Importantes:
        </p>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            O arquivo será enviado e armazenado diretamente no bucket do Backblaze B2 (ou no volume
            local seguro caso o B2 ainda não esteja configurado).
          </li>
          <li>
            Após o upload, o dump aparecerá imediatamente na aba <strong>Backups no S3</strong> com
            a tag <strong>Importado</strong>.
          </li>
          <li>Você poderá baixá-lo ou restaurá-lo a qualquer momento pela tabela de backups.</li>
        </ul>
      </div>
    </div>
  );
};
