/**
 * Access denied dialog for learners attempting professional pathway
 */
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useNavigate } from 'react-router-dom';

export default function AccessDenied() {
  const navigate = useNavigate();

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-card rounded-lg border border-border max-w-sm w-full p-6 text-right">
        <div className="flex justify-center mb-4">
          <AlertTriangle className="w-12 h-12 text-amber-600" />
        </div>
        
        <h2 className="text-lg font-bold text-foreground mb-3">גישה מוגבלת</h2>
        
        <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
          הגישה לסביבת העבודה המקצועית מיועדת למשתמשים בעלי הרשאת Professional, Instructor או Admin.
        </p>
        
        <div className="flex gap-3">
          <Button
            onClick={() => navigate('/')}
            variant="outline"
            className="flex-1"
          >
            חזרה לדף הבית
          </Button>
          <Button
            onClick={() => navigate('/learning')}
            className="flex-1"
          >
            למידה ואימון
          </Button>
        </div>
      </div>
    </div>
  );
}