import { useState, useRef, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Upload, FileText, Loader2, ArrowLeft, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import PrivacyBanner from '@/components/PrivacyBanner';
import MappingConfirmation from '@/components/MappingConfirmation';
import ParseDiagnostics from '@/components/ParseDiagnostics';
import { parseWorkbookFile, autoDetect, buildParsedRows } from '@/lib/xlsxParser';
import { processProtocolFile, toProfessionalPreviewRows } from '@/lib/protocolImportEngine';
import WorkflowStepper from '@/components/WorkflowStepper';

export default function FileUpload() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [assessment, setAssessment] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState(null);
  const [parsing, setParsing] = useState(false);
  const [detection, setDetection] = useState(null); // autoDetect result
  const [diagInfo, setDiagInfo] = useState(null);   // { filename, ext, sheets, error }
  const fileInputRef = useRef();

  useEffect(() => {
    base44.entities.Assessment.filter({ id }).then(list => {
      if (list.length > 0) setAssessment(list[0]);
    });
  }, [id]);

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) processFile(f);
  };

  const handleFileInput = (e) => {
    const f = e.target.files[0];
    if (f) processFile(f);
  };

  const processFile = async (f) => {
    const ext = f.name.split('.').pop().toLowerCase();
    if (!['csv', 'xls', 'xlsx'].includes(ext)) {
      setDiagInfo({ filename: f.name, ext, sheets: [], error: 'סוג הקובץ אינו נתמך. יש להעלות קובץ XLSX, XLS או CSV.' });
      return;
    }

    setFile(f);
    setDetection(null);
    setDiagInfo(null);
    setParsing(true);

    try {
      // All upload surfaces first pass through the shared canonical engine.
      // It uses stable column indices, so blank/duplicate/broken headers do not
      // cause the selected mapping to be lost between screens.
      try {
        const canonical = await processProtocolFile(f);
        if (canonical.quality.canImport) {
          setParsing(false);
          navigate(`/assessments/${id}/preview`, {
            state: {
              parsedRows: toProfessionalPreviewRows(canonical),
              filename: f.name,
              sourceType: f.name.toLowerCase().endsWith('.csv') ? 'CSV' : 'Excel',
              detectedColumns: canonical.detectedColumns,
              sheetName: canonical.sheetName,
              headerRowNumber: canonical.headerRowNumber,
              sequential: false,
              ignoredColumns: [],
              autoDetected: true,
              importQuality: canonical.quality,
              parserVersion: canonical.parser_version,
            },
          });
          return;
        }
      } catch {
        // Ambiguous files continue to the explicit mapping UI below.
      }

      const sheets = await parseWorkbookFile(f);

      if (!sheets || sheets.length === 0) {
        throw new Error('הקובץ ריק או אינו מכיל גיליונות.');
      }

      const result = autoDetect(sheets);

      if (!result) {
        throw new Error('לא ניתן לנתח את מבנה הקובץ.');
      }

      setParsing(false);
      setDetection(result);

      // If columns detected with high confidence, skip mapping confirmation
      // and go directly to the response-review page
      if (result.confidence === 'high' && result.itemCol && result.responseCol) {
        const currentSheet = sheets[result.selectedSheetIdx] ?? sheets[0];
        const parsedRows = buildParsedRows(
          currentSheet.matrix,
          result.headerRowIdx,
          result.itemCol,
          result.responseCol,
          result.obsCol,
          result.timeCol,
        );
        navigate(`/assessments/${id}/preview`, {
          state: {
            parsedRows,
            filename: f.name,
            sourceType: f.name.toLowerCase().endsWith('.csv') ? 'CSV' : 'Excel',
            detectedColumns: {
              item: result.itemCol,
              response: result.responseCol,
              obs: result.obsCol,
            },
            sheetName: currentSheet.sheetName,
            headerRowNumber: result.headerRowIdx + 1,
            sequential: false,
            ignoredColumns: result.ignoredCols ?? [],
            autoDetected: true,
          },
        });
      }
      // else: show MappingConfirmation (existing behavior for medium/low confidence)
    } catch (err) {
      setParsing(false);
      setDiagInfo({
        filename: f.name,
        ext,
        sheets: [],
        error: err.message || 'שגיאה לא ידועה בקריאת הקובץ',
      });
    }
  };

  const handleMappingConfirmed = ({ parsedRows, detectedColumns, sheetName, headerRowNumber, sequential }) => {
    navigate(`/assessments/${id}/preview`, {
      state: {
        parsedRows,
        filename: file.name,
        sourceType: file.name.toLowerCase().endsWith('.csv') ? 'CSV' : 'Excel',
        detectedColumns,
        sheetName,
        headerRowNumber,
        sequential,
        ignoredColumns: detection?.ignoredCols ?? [],
      },
    });
  };

  const handleMappingCancel = () => {
    setDetection(null);
    setFile(null);
    setDiagInfo(null);
  };

  return (
    <div className="max-w-2xl mx-auto">
      <div className="flex items-center gap-2 mb-6">
        <button onClick={() => navigate(`/assessments/${id}/intake`)} className="text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-4 h-4 rotate-180" />
        </button>
        <div>
          <h1 className="text-2xl font-heading font-bold text-foreground">העלאת קובץ</h1>
          {assessment && <p className="text-sm text-muted-foreground font-mono mt-0.5">קוד נבדק: {assessment.subject_code}</p>}
        </div>
      </div>

      <WorkflowStepper assessmentId={id} currentStep={1} completedSteps={[]} />

      <PrivacyBanner />

      {/* Format Info */}
      <div className="bg-card border border-border rounded-lg p-4 mb-5 text-sm">
        <p className="font-semibold text-foreground mb-2 flex items-center gap-2">
          <Info className="w-4 h-4 text-primary" />
          מבנה הקובץ המצופה
        </p>
        <p className="text-muted-foreground mb-3">הקובץ צריך להכיל לפחות את העמודות הבאות:</p>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <p className="font-medium text-foreground text-xs mb-1">עמודת מספר פריט (חובה):</p>
            <code className="text-xs text-muted-foreground">item_number, מספר פריט, פריט, מספר, תגובה</code>
          </div>
          <div>
            <p className="font-medium text-foreground text-xs mb-1">עמודת תשובה:</p>
            <code className="text-xs text-muted-foreground">response_text, תשובה, תגובה, תשובת הנבדק, השלמה</code>
          </div>
        </div>
        <p className="text-muted-foreground text-xs mt-3">
          עמודות ציון, תמה, קטגוריה ופרשנות יתעלמו אוטומטית. הקובץ מנותח ישירות בדפדפן — לא מועלה לשרת.
        </p>
      </div>

      {/* Drop Zone — only show when no detection yet */}
      {!detection && (
        <div
          onDragOver={e => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => !parsing && fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-12 text-center transition-all ${
            parsing ? 'cursor-default border-primary/40' :
            dragging ? 'border-primary bg-primary/10 cursor-copy' :
            'border-border hover:border-primary/50 hover:bg-muted/30 cursor-pointer'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xls,.xlsx"
            className="hidden"
            onChange={handleFileInput}
          />
          {parsing ? (
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="w-10 h-10 text-primary animate-spin" />
              <p className="text-sm font-medium text-foreground">מנתח קובץ...</p>
              <p className="text-xs text-muted-foreground">הנתונים מעובדים ישירות בדפדפן</p>
            </div>
          ) : file && !diagInfo ? (
            <div className="flex flex-col items-center gap-3">
              <FileText className="w-10 h-10 text-primary" />
              <p className="text-sm font-medium text-foreground">{file.name}</p>
              <p className="text-xs text-muted-foreground">לחץ לבחירת קובץ אחר</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3">
              <Upload className="w-10 h-10 text-muted-foreground" />
              <div>
                <p className="text-sm font-medium text-foreground mb-1">גרור קובץ לכאן או לחץ לבחירה</p>
                <p className="text-xs text-muted-foreground">XLSX, XLS, CSV</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Diagnostics */}
      {diagInfo && (
        <ParseDiagnostics
          filename={diagInfo.filename}
          ext={diagInfo.ext}
          sheets={diagInfo.sheets}
          error={diagInfo.error}
        />
      )}
      {diagInfo && (
        <div className="mt-3">
          <Button variant="outline" size="sm" onClick={() => { setDiagInfo(null); setFile(null); }}>
            נסה קובץ אחר
          </Button>
        </div>
      )}

      {/* Mapping confirmation step */}
      {detection && file && (
        <MappingConfirmation
          detection={detection}
          filename={file.name}
          onConfirm={handleMappingConfirmed}
          onCancel={handleMappingCancel}
        />
      )}
    </div>
  );
}
