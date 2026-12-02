import { Compass } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusState } from '../components/StatusState';

export function NotFoundPage() {
  return (
    <StatusState
      icon={Compass}
      title="Page not found"
      description="This page went for a run and never came back."
      action={<Link to="/" className="btn-primary">Go home</Link>}
    />
  );
}
