'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { Task, TaskSession, TaskStatus, TaskType } from '@/types/tasks';

const STORAGE_KEY = 'nano_task_session';
const MAX_TASKS = 100;
const MAX_AGE_DAYS = 7;

interface TaskContextValue {
  tasks: Task[];
  addTask: (task: Omit<Task, 'id' | 'createdAt'>) => Task;
  updateTask: (id: string, updates: Partial<Task>) => void;
  removeTask: (id: string) => void;
  clearCompleted: () => void;
  getTasksByStatus: (status: TaskStatus) => Task[];
  getTasksByType: (type: TaskType) => Task[];
}

const TaskContext = createContext<TaskContextValue | undefined>(undefined);

/**
 * Generate a simple unique ID
 */
function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Clean up old completed tasks
 */
function cleanupOldTasks(tasks: Task[]): Task[] {
  const maxAge = MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
  const now = Date.now();

  return tasks.filter(task => {
    // Keep all active tasks
    if (task.status === 'queued' || task.status === 'processing') {
      return true;
    }

    // Remove old completed/failed tasks
    if (task.completedAt && (now - task.completedAt) > maxAge) {
      return false;
    }

    return true;
  });
}

/**
 * Limit total number of tasks
 */
function limitTasks(tasks: Task[]): Task[] {
  if (tasks.length <= MAX_TASKS) {
    return tasks;
  }

  // Sort by createdAt descending (newest first)
  const sorted = [...tasks].sort((a, b) => b.createdAt - a.createdAt);

  // Keep all active tasks + newest completed tasks up to MAX_TASKS
  const active = sorted.filter(t => t.status === 'queued' || t.status === 'processing');
  const completed = sorted.filter(t => t.status !== 'queued' && t.status !== 'processing');

  const remainingSlots = MAX_TASKS - active.length;
  return [...active, ...completed.slice(0, remainingSlots)];
}

export function TaskProvider({ children }: { children: React.ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const session: TaskSession = JSON.parse(stored);
        const cleanedTasks = cleanupOldTasks(session.tasks);
        const limitedTasks = limitTasks(cleanedTasks);
        setTasks(limitedTasks);
      }
    } catch (error) {
      console.error('Failed to load tasks from localStorage:', error);
    } finally {
      setIsHydrated(true);
    }
  }, []);

  // Persist to localStorage on change (debounced)
  useEffect(() => {
    if (!isHydrated) return;

    const timeoutId = setTimeout(() => {
      try {
        const session: TaskSession = {
          tasks,
          lastUpdated: Date.now(),
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      } catch (error) {
        console.error('Failed to save tasks to localStorage:', error);
      }
    }, 300); // Debounce by 300ms

    return () => clearTimeout(timeoutId);
  }, [tasks, isHydrated]);

  const addTask = useCallback((taskData: Omit<Task, 'id' | 'createdAt'>): Task => {
    const newTask: Task = {
      ...taskData,
      id: generateId(),
      createdAt: Date.now(),
    };

    setTasks(prevTasks => {
      const updated = [newTask, ...prevTasks];
      return limitTasks(updated);
    });

    return newTask;
  }, []);

  const updateTask = useCallback((id: string, updates: Partial<Task>) => {
    setTasks(prevTasks =>
      prevTasks.map(task =>
        task.id === id ? { ...task, ...updates } : task
      )
    );
  }, []);

  const removeTask = useCallback((id: string) => {
    setTasks(prevTasks => prevTasks.filter(task => task.id !== id));
  }, []);

  const clearCompleted = useCallback(() => {
    setTasks(prevTasks =>
      prevTasks.filter(task =>
        task.status !== 'completed' && task.status !== 'failed'
      )
    );
  }, []);

  const getTasksByStatus = useCallback((status: TaskStatus): Task[] => {
    return tasks.filter(task => task.status === status);
  }, [tasks]);

  const getTasksByType = useCallback((type: TaskType): Task[] => {
    return tasks.filter(task => task.type === type);
  }, [tasks]);

  const value = useMemo(
    () => ({
      tasks,
      addTask,
      updateTask,
      removeTask,
      clearCompleted,
      getTasksByStatus,
      getTasksByType,
    }),
    [tasks, addTask, updateTask, removeTask, clearCompleted, getTasksByStatus, getTasksByType]
  );

  return <TaskContext.Provider value={value}>{children}</TaskContext.Provider>;
}

export function useTasks(): TaskContextValue {
  const context = useContext(TaskContext);
  if (context === undefined) {
    throw new Error('useTasks must be used within a TaskProvider');
  }
  return context;
}
