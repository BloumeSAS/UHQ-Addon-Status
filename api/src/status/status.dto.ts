import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsNumber, IsOptional, IsString, Length, MaxLength, Min, Max } from 'class-validator';

export class SubscribeDto {
  @IsBoolean() on!: boolean;
}

export class IncidentDto {
  @IsString() @Length(3, 160) title!: string;
  @IsOptional() @IsString() @MaxLength(160) title_en?: string;
  @IsOptional() @IsIn(['incident', 'maintenance']) kind?: string;
  @IsOptional() @IsIn(['none', 'minor', 'major', 'critical']) impact?: string;
  @IsOptional() @IsIn(['investigating', 'identified', 'monitoring', 'resolved']) status?: string;
  @IsOptional() @IsString() @MaxLength(4000) body?: string;
  @IsOptional() @IsString() @MaxLength(4000) body_en?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(60) @IsString({ each: true }) components?: string[];
  @IsOptional() @IsString() @MaxLength(40) scheduled_for?: string;
  @IsOptional() @IsString() @MaxLength(40) scheduled_until?: string;
}

export class IncidentPatchDto {
  @IsOptional() @IsString() @Length(3, 160) title?: string;
  @IsOptional() @IsString() @MaxLength(160) title_en?: string;
  @IsOptional() @IsIn(['none', 'minor', 'major', 'critical']) impact?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(60) @IsString({ each: true }) components?: string[];
  @IsOptional() @IsBoolean() hidden?: boolean;
  @IsOptional() @IsString() @MaxLength(40) scheduled_for?: string;
  @IsOptional() @IsString() @MaxLength(40) scheduled_until?: string;
}

export class UpdateDto {
  @IsIn(['investigating', 'identified', 'monitoring', 'resolved', 'scheduled', 'in_progress', 'completed']) status!: string;
  @IsString() @Length(1, 4000) body!: string;
  @IsOptional() @IsString() @MaxLength(4000) body_en?: string;
}

export class SettingsDto {
  @IsOptional() @IsBoolean() public_enabled?: boolean;
  @IsOptional() @IsString() @MaxLength(80) title?: string;
  @IsOptional() @IsString() @MaxLength(500) announcement?: string;
  @IsOptional() @IsNumber() @Min(10) @Max(600) interval_s?: number;
  @IsOptional() @IsNumber() @Min(1) @Max(20) fail_threshold?: number;
  @IsOptional() @IsNumber() @Min(20) @Max(3600) gap_threshold_s?: number;
  @IsOptional() @IsNumber() @Min(1) @Max(720) gap_max_hours?: number;
  @IsOptional() @IsBoolean() auto_incidents?: boolean;
  @IsOptional() @IsBoolean() show_addons?: boolean;
  @IsOptional() @IsBoolean() show_ports?: boolean;
  @IsOptional() @IsBoolean() show_categories?: boolean;
  @IsOptional() @IsBoolean() notify_admins?: boolean;
  @IsOptional() @IsBoolean() notify_subscribers?: boolean;
  @IsOptional() @IsString() @MaxLength(500) webhook_url?: string;
  @IsOptional() @IsNumber() @Min(30) @Max(365) retention_days?: number;
}
