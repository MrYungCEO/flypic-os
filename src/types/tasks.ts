/**
 * Task tracking types for session persistence and active task monitoring
 */

export type TaskType =
  | 'image_generation'
  | 'video_generation'
  | 'motion_transfer'
  | 'workflow_execution'
  | 'scheduled_workflow';

export type TaskStatus =
  | 'queued'      // Created but not started
  | 'processing'  // Currently running
  | 'completed'   // Successfully finished
  | 'failed'      // Error occurred
  | 'cancelled';  // User cancelled

export interface TaskResult {
  imageUrl?: string;
  videoUrl?: string;
  generationIds?: string[];
  workflowExecutionId?: string;
  [key: string]: any;
}

export interface Task {
  id: string;                    // Unique identifier (cuid)
  type: TaskType;
  status: TaskStatus;
  title: string;                 // Display name e.g., "Generating Image"
  description?: string;          // Optional details e.g., prompt
  progress?: number;             // 0-100 percentage
  createdAt: number;             // timestamp
  startedAt?: number;            // timestamp when processing started
  completedAt?: number;          // timestamp when finished
  error?: string;                // Error message if failed
  result?: TaskResult;           // Output data when completed
  metadata?: Record<string, any>; // Task-specific data
}

/**
 * Session storage structure for localStorage
 */
export interface TaskSession {
  tasks: Task[];
  lastUpdated: number;
}

/**
 * Notification types
 */
export type NotificationType = 'success' | 'error' | 'info' | 'warning';

export interface Notification {
  id: string;
  type: NotificationType;
  message: string;
  duration?: number;
  action?: {
    label: string;
    onClick: () => void;
  };
}
