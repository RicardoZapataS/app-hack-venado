export interface CompanyTask {
  id: string;
  task_description: string;
  estimated_time_mins: number;
}

export interface CompanyTasksResponse {
  category_id: string;
  total_tasks: number;
  total_estimated_time_mins: number;
  tasks: CompanyTask[];
}
